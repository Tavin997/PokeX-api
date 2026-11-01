import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	StarterPokemonRequiredError,
	PokemonNotInPartyError,
	PokemonInActiveBattleError,
	PokemonNotOwnedError,
	UserAlreadyHasPokemonError,
	UserNotFoundError,
} from '../../domain/errors/user-pokemon.errors';
import { calculateMaxHp } from '../../domain/entities/pokemon-health';
import { UsersRepository } from '../../domain/repositories/users.repository';

const evolutionPokemonSelect = {
	id: true,
	name: true,
	frontSpriteUrl: true,
	backSpriteUrl: true,
	types: true,
	stats: true,
} as const;

const pokemonWithEvolutions = {
	include: {
		evolutionsFrom: {
			include: { toPokemon: { select: evolutionPokemonSelect } },
			orderBy: { toPokemonId: 'asc' as const },
		},
	},
};

function mapPokemonWithEvolutions(
	pokemon: Prisma.PokemonGetPayload<{ include: typeof pokemonWithEvolutions.include }>,
) {
	const { evolutionsFrom, ...species } = pokemon;
	return {
		...species,
		evolutions: evolutionsFrom.map(({ toPokemon }) => toPokemon),
	};
}

@Injectable()
export class PrismaUsersRepository implements UsersRepository {
	constructor(private readonly prisma: PrismaService) {}

	findById(userId: string): Promise<User | null> {
		return this.prisma.user.findUnique({
			where: { id: userId },
		});
	}

	async assignStarterPokemon(userId: string, pokemonId: number): Promise<User> {
		return this.prisma.$transaction(async (transaction) => {
			const lockedUsers = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM users WHERE id = ${userId} FOR UPDATE
			`;
			if (lockedUsers.length === 0) {
				throw new UserNotFoundError();
			}

			const user = await transaction.user.findUnique({
				where: { id: userId },
				select: {
					id: true,
					pokemon: { select: { id: true, partySlot: true } },
				},
			});

			if (!user) {
				throw new UserNotFoundError();
			}
			if (user.pokemon.length > 0) {
				throw new UserAlreadyHasPokemonError();
			}
			const pokemonSpecies = await transaction.pokemon.findUniqueOrThrow({
				where: { id: pokemonId },
				select: { stats: true },
			});

			const occupiedSlots = new Set(user.pokemon.map((entry) => entry.partySlot).filter((slot): slot is number => slot !== null));
			let nextPartySlot = 1;

			while (occupiedSlots.has(nextPartySlot)) {
				nextPartySlot += 1;
			}

			const updatedUser = await transaction.user.update({
				where: { id: userId },
				data: {
					pokemon: {
						create: {
							pokemonId,
							inParty: true,
							partySlot: nextPartySlot,
							experience: 0,
							level: 1,
							currentHp: calculateMaxHp(pokemonSpecies.stats, 1),
						},
					},
				},
			});

			await transaction.pokedexEntry.upsert({
				where: { userId_pokemonId: { userId, pokemonId } },
				create: { userId, pokemonId, seen: true, caught: true },
				update: { seen: true, caught: true },
			});

			return updatedUser;
		});
	}

	findPokemon(userId: string) {
		return this.prisma.userPokemon.findMany({
			where: { userId },
			include: { pokemon: pokemonWithEvolutions },
			orderBy: [{ inParty: 'desc' }, { partySlot: 'asc' }, { createdAt: 'asc' }],
		}).then((entries) => entries.map(({ pokemon, ...entry }) => ({
			...entry,
			pokemon: mapPokemonWithEvolutions(pokemon),
		})));
	}

	findParty(userId: string) {
		return this.prisma.userPokemon.findMany({
			where: { userId, inParty: true },
			include: { pokemon: pokemonWithEvolutions },
			orderBy: { partySlot: 'asc' },
		}).then((entries) => entries.map(({ pokemon, ...entry }) => ({
			...entry,
			pokemon: mapPokemonWithEvolutions(pokemon),
		})));
	}

	async findPokedex(userId: string) {
		const allPokemon = await this.prisma.pokemon.findMany({
			select: {
				id: true,
				name: true,
				frontSpriteUrl: true,
				backSpriteUrl: true,
				types: true,
				stats: true,
				evolutionsFrom: {
					select: {
						toPokemon: { select: evolutionPokemonSelect },
					},
					orderBy: { toPokemonId: 'asc' },
				},
			},
			orderBy: { id: 'asc' },
		});

		const user = await this.prisma.user.findUnique({
			where: { id: userId },
			include: {
				pokedex: {
					select: {
						pokemonId: true,
						seen: true,
						caught: true,
					},
				},
			},
		});

		const userEntries = user?.pokedex ?? [];
		const entryMap = new Map<number, { seen: boolean; caught: boolean }>(
			userEntries.map((entry: { pokemonId: number; seen: boolean; caught: boolean }) => [
				entry.pokemonId,
				{ seen: entry.seen, caught: entry.caught },
			]),
		);

		return allPokemon.map(({ evolutionsFrom, ...pokemon }) => {
			const status: { seen: boolean; caught: boolean } =
				entryMap.get(pokemon.id) ?? { seen: false, caught: false };

			return {
				pokemonId: pokemon.id,
				name: pokemon.name,
				frontSpriteUrl: pokemon.frontSpriteUrl,
				backSpriteUrl: pokemon.backSpriteUrl,
				types: pokemon.types,
				stats: pokemon.stats,
				evolutions: evolutionsFrom.map(({ toPokemon }) => toPokemon),
				seen: status.seen,
				caught: status.caught,
			};
		});
	}

	async addPokemonToCollection(userId: string, pokemonId: number) {
		return this.prisma.$transaction(async (transaction) => {
			const lockedUsers = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM users WHERE id = ${userId} FOR UPDATE
			`;
			if (lockedUsers.length === 0) {
				throw new UserNotFoundError();
			}

			const starter = await transaction.userPokemon.findFirst({
				where: { userId },
				select: { id: true },
			});
			if (!starter) {
				throw new StarterPokemonRequiredError();
			}

			const existing = await transaction.userPokemon.findFirst({
				where: { userId, pokemonId },
			});
			const pokemonSpecies = await transaction.pokemon.findUniqueOrThrow({
				where: { id: pokemonId },
				select: { stats: true },
			});

			const userPokemon = existing ?? await transaction.userPokemon.create({
				data: {
					userId,
					pokemonId,
					inParty: false,
					experience: 0,
					level: 1,
					currentHp: calculateMaxHp(pokemonSpecies.stats, 1),
				},
			});

			await transaction.pokedexEntry.upsert({
				where: { userId_pokemonId: { userId, pokemonId } },
				create: { userId, pokemonId, seen: true, caught: true },
				update: { seen: true, caught: true },
			});

			return userPokemon;
		});
	}

	async addPokemonToParty(userId: string, userPokemonId: string) {
		const partyPokemon = await this.prisma.userPokemon.findMany({
			where: { userId, inParty: true },
			select: { partySlot: true },
		});

		if (partyPokemon.length >= 6) {
			throw new Error('A party já está cheia. Remove um Pokémon antes de adicionar outro.');
		}

		const pokemon = await this.prisma.userPokemon.findUnique({
			where: { id: userPokemonId },
		});

		if (!pokemon || pokemon.userId !== userId) {
			throw new Error('Pokémon não pertence ao usuário');
		}

		const occupiedSlots = new Set(
			partyPokemon
				.map(({ partySlot }) => partySlot)
				.filter((slot): slot is number => slot !== null),
		);
		let partySlot = 1;

		while (occupiedSlots.has(partySlot)) {
			partySlot += 1;
		}

		return this.prisma.userPokemon.update({
			where: { id: userPokemonId },
			data: {
				inParty: true,
				partySlot,
			},
		});
	}

	async removePokemonFromParty(userId: string, userPokemonId: string) {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			const mapProgress = await transaction.userMapProgress.findUnique({
				where: { userId },
				select: { activeBattleData: true },
			});
			const activeBattle = mapProgress?.activeBattleData;
			if (
				typeof activeBattle === 'object' &&
				activeBattle !== null &&
				!Array.isArray(activeBattle) &&
				(activeBattle.status === 'ACTIVE' || activeBattle.status === 'PLAYER_FAINTED') &&
				activeBattle.playerUserPokemonId === userPokemonId
			) {
				throw new PokemonInActiveBattleError();
			}
			const pokemon = await transaction.userPokemon.findUnique({
				where: { id: userPokemonId },
			});
			if (!pokemon || pokemon.userId !== userId) {
				throw new PokemonNotOwnedError();
			}
			if (!pokemon.inParty) {
				throw new PokemonNotInPartyError();
			}

			const removedPokemon = await transaction.userPokemon.update({
				where: { id: userPokemonId },
				data: { inParty: false, partySlot: null },
			});
			const remainingParty = await transaction.userPokemon.findMany({
				where: { userId, inParty: true },
				orderBy: { partySlot: 'asc' },
				select: { id: true, partySlot: true },
			});

			for (const [index, member] of remainingParty.entries()) {
				const nextSlot = index + 1;
				if (member.partySlot !== nextSlot) {
					await transaction.userPokemon.update({
						where: { id: member.id },
						data: { partySlot: nextSlot },
					});
				}
			}

			return removedPokemon;
		});
	}
}