import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	BasicPokemon,
	PokemonBattleEncounter,
	PokemonRepository,
	STARTER_POKEMON_IDS,
} from '../../domain/repositories/pokemon.repository';

const evolutionPokemonSelect = {
	id: true,
	name: true,
	frontSpriteUrl: true,
	backSpriteUrl: true,
	types: true,
	stats: true,
} as const;

const pokemonWithEvolutions = {
	evolutionsFrom: {
		include: { toPokemon: { select: evolutionPokemonSelect } },
		orderBy: { toPokemonId: 'asc' as const },
	},
};

function mapPokemonWithEvolutions(pokemon: {
	id: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	types: BasicPokemon['types'];
	stats: BasicPokemon['stats'];
	evolutionsFrom: Array<{ toPokemon: BasicPokemon['evolutions'][number] }>;
}): BasicPokemon {
	const { evolutionsFrom, ...species } = pokemon;
	return {
		...species,
		evolutions: evolutionsFrom.map(({ toPokemon }) => toPokemon),
	};
}

@Injectable()
export class PrismaPokemonRepository implements PokemonRepository {
	constructor(private readonly prisma: PrismaService) {}

	async findById(id: number): Promise<BasicPokemon | null> {
		const pokemon = await this.prisma.pokemon.findUnique({
			where: { id },
			include: pokemonWithEvolutions,
		});
		return pokemon ? mapPokemonWithEvolutions(pokemon) : null;
	}

	async findStarters(): Promise<BasicPokemon[]> {
		const pokemon = await this.prisma.pokemon.findMany({
			where: { id: { in: [...STARTER_POKEMON_IDS] } },
			include: pokemonWithEvolutions,
			orderBy: { id: 'asc' },
		});
		return pokemon.map(mapPokemonWithEvolutions);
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