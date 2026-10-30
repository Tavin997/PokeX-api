import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	BasicPokemon,
	PokemonBattleEncounter,
	PokemonRepository,
	STARTER_POKEMON_IDS,
} from '../../domain/repositories/pokemon.repository';

@Injectable()
export class PrismaPokemonRepository implements PokemonRepository {
	constructor(private readonly prisma: PrismaService) {}

	findById(id: number): Promise<BasicPokemon | null> {
		return this.prisma.pokemon.findUnique({
			where: { id },
			select: {
				id: true,
				name: true,
				frontSpriteUrl: true,
				backSpriteUrl: true,
				types: true,
				stats: true,
			},
		});
	}

	findStarters(): Promise<BasicPokemon[]> {
		return this.prisma.pokemon.findMany({
			where: { id: { in: [...STARTER_POKEMON_IDS] } },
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
	}

	async findRandomBattleEncounter(): Promise<PokemonBattleEncounter | null> {
		const pokemonIds = await this.prisma.pokemon.findMany({
			select: { id: true },
			orderBy: { id: 'asc' },
		});

		if (pokemonIds.length === 0) {
			return null;
		}

		const selected = pokemonIds[randomInt(pokemonIds.length)];
		return this.findBattleEncounterById(selected.id);
	}

	findBattleEncounterById(id: number): Promise<PokemonBattleEncounter | null> {
		return this.prisma.pokemon.findUnique({
			where: { id },
			include: {
				moves: {
					include: { move: true },
					orderBy: { moveId: 'asc' },
				},
			},
		});
	}
}