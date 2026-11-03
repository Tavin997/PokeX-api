import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { BattleMove } from '../../../battles/domain/battle-rules';
import { EncounterCandidate } from '../../../rooms/domain/entities/encounter-rules';
import {
	BasicPokemon,
	PokemonBattleEncounter,
	PokemonEvolutionPokemon,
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

	findEncounterCandidates(): Promise<EncounterCandidate[]> {
		return this.prisma.pokemon.findMany({
			select: { id: true, types: true, rarity: true },
			orderBy: { id: 'asc' },
		});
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

	async findOwnedEvolutions(userId: string, pokemonId: number): Promise<PokemonEvolutionPokemon[]> {
		const evolutions = await this.prisma.pokemonEvolution.findMany({
			where: { fromPokemonId: pokemonId, toPokemon: { owners: { some: { userId } } } },
			include: { toPokemon: { select: evolutionPokemonSelect } },
			orderBy: { toPokemonId: 'asc' },
		});
		return evolutions.map(({ toPokemon }) => toPokemon);
	}

	findMoveCatalog(): Promise<BattleMove[]> {
		return this.prisma.move.findMany({
			where: { pokemon: { some: {} } },
			select: { id: true, name: true, power: true, accuracy: true, pp: true, type: true, damageClass: true },
			orderBy: { id: 'asc' },
		});
	}
}
