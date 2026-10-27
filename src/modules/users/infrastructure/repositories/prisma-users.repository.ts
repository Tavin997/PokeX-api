import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	StarterPokemonRequiredError,
	UserAlreadyHasPokemonError,
	UserNotFoundError,
} from '../../domain/errors/user-pokemon.errors';
import { UsersRepository } from '../../domain/repositories/users.repository';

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
			include: { pokemon: true },
			orderBy: [{ inParty: 'desc' }, { partySlot: 'asc' }, { createdAt: 'asc' }],
		});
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

		return allPokemon.map((pokemon) => {
			const status: { seen: boolean; caught: boolean } =
				entryMap.get(pokemon.id) ?? { seen: false, caught: false };

			return {
				pokemonId: pokemon.id,
				name: pokemon.name,
				frontSpriteUrl: pokemon.frontSpriteUrl,
				backSpriteUrl: pokemon.backSpriteUrl,
				types: pokemon.types,
				stats: pokemon.stats,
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

			const userPokemon = existing ?? await transaction.userPokemon.create({
				data: {
					userId,
					pokemonId,
					inParty: false,
					experience: 0,
					level: 1,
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
}