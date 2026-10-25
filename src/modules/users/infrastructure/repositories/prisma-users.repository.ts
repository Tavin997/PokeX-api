import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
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
		const user = await this.prisma.user.findUnique({
			where: { id: userId },
			select: { id: true, pokemon: { select: { partySlot: true } } },
		});

		if (!user) {
			throw new Error('Usuário não encontrado');
		}

		const occupiedSlots = new Set(user.pokemon.map((entry) => entry.partySlot).filter((slot): slot is number => slot !== null));
		let nextPartySlot = 1;

		while (occupiedSlots.has(nextPartySlot)) {
			nextPartySlot += 1;
		}

		return this.prisma.user.update({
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
		const existing = await this.prisma.userPokemon.findFirst({
			where: { userId, pokemonId },
		});

		if (existing) {
			return existing;
		}

		const user = await this.prisma.user.findUnique({
			where: { id: userId },
			select: { id: true },
		});

		if (!user) {
			throw new Error('Usuário não encontrado');
		}

		return this.prisma.userPokemon.create({
			data: {
				userId,
				pokemonId,
				inParty: false,
				experience: 0,
				level: 1,
			},
		});
	}

	findUserPokemonById(userPokemonId: string) {
		return this.prisma.userPokemon.findUnique({
			where: { id: userPokemonId },
			include: { pokemon: true },
		});
	}

	async addPokemonToParty(userId: string, userPokemonId: string) {
		const currentPartyCount = await this.prisma.userPokemon.count({
			where: { userId, inParty: true },
		});

		if (currentPartyCount >= 6) {
			throw new Error('A party já está cheia. Remove um Pokémon antes de adicionar outro.');
		}

		const pokemon = await this.prisma.userPokemon.findUnique({
			where: { id: userPokemonId },
		});

		if (!pokemon || pokemon.userId !== userId) {
			throw new Error('Pokémon não pertence ao usuário');
		}

		const nextPartySlot = await this.prisma.userPokemon.findFirst({
			where: { userId, inParty: true },
			orderBy: { partySlot: 'asc' },
			select: { partySlot: true },
		});

		const partySlot = nextPartySlot?.partySlot ? Math.max(nextPartySlot.partySlot + 1, 1) : 1;

		return this.prisma.userPokemon.update({
			where: { id: userPokemonId },
			data: {
				inParty: true,
				partySlot,
			},
		});
	}
}