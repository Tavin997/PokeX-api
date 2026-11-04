import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { BattleMove, toBattleMove, toBattleMoves } from '../../../battles/domain/battle-rules';
import { EncounterCandidate } from '../../../rooms/domain/entities/encounter-rules';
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
				learnset: {
					where: { method: 'LEVEL_UP' },
					include: { move: true },
					orderBy: [{ level: 'asc' }, { moveId: 'asc' }],
				},
			},
		});
	}

	async findMoveCatalog(): Promise<BattleMove[]> {
		const moves = await this.prisma.move.findMany({
			where: { learnsets: { some: {} } },
			orderBy: { id: 'asc' },
		});
		return moves.map(toBattleMove);
	}

	async findMoves(ids: number[]): Promise<BattleMove[]> {
		if (ids.length === 0) {
			return [];
		}
		const moves = await this.prisma.move.findMany({ where: { id: { in: ids } } });
		return toBattleMoves(ids, moves);
	}
}
