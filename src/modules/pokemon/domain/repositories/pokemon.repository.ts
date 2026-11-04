import { Prisma } from '@prisma/client';
import { BattleMove, toBattleMoves } from '../../../battles/domain/battle-rules';
import { defaultMoveSet, LevelUpMove } from '../entities/pokemon-moves';
import { EncounterCandidate } from '../../../rooms/domain/entities/encounter-rules';

export const STARTER_POKEMON_IDS = [1, 4, 7] as const;

export type PokemonEvolutionPokemon = {
	id: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	types: Prisma.JsonValue;
	stats: Prisma.JsonValue;
};

export type BasicPokemon = {
	id: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	types: Prisma.JsonValue;
	stats: Prisma.JsonValue;
	evolutions: PokemonEvolutionPokemon[];
};

// A species with its FireRed level-up moves (`learnset`, oldest first).
export type PokemonBattleEncounter = Prisma.PokemonGetPayload<{
	include: { learnset: { include: { move: true } } };
}>;

export function levelUpMoves(species: PokemonBattleEncounter): LevelUpMove[] {
	return species.learnset.map(({ level, moveId }) => ({ level, moveId }));
}

// The moves a wild Pokémon of this species uses at this level: the last four it learned.
export function wildMoves(species: PokemonBattleEncounter, level: number): BattleMove[] {
	return toBattleMoves(
		defaultMoveSet(levelUpMoves(species), level).moveIds,
		species.learnset.map(({ move }) => move),
	);
}

export abstract class PokemonRepository {
	abstract findById(id: number): Promise<BasicPokemon | null>;

	abstract findStarters(): Promise<BasicPokemon[]>;

	abstract findEncounterCandidates(): Promise<EncounterCandidate[]>;

	abstract findBattleEncounterById(id: number): Promise<PokemonBattleEncounter | null>;

	// Every move some species learns: what Metronome can call.
	abstract findMoveCatalog(): Promise<BattleMove[]>;

	// The moves with these ids, in the given order.
	abstract findMoves(ids: number[]): Promise<BattleMove[]>;
}