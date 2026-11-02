import { Prisma } from '@prisma/client';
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

export type PokemonBattleEncounter = Prisma.PokemonGetPayload<{
	include: { moves: { include: { move: true } } };
}>;

export abstract class PokemonRepository {
	abstract findById(id: number): Promise<BasicPokemon | null>;

	abstract findStarters(): Promise<BasicPokemon[]>;

	abstract findEncounterCandidates(): Promise<EncounterCandidate[]>;

	abstract findBattleEncounterById(id: number): Promise<PokemonBattleEncounter | null>;

	// Next stages of the species that the trainer has in the collection right now.
	abstract findOwnedEvolutions(userId: string, pokemonId: number): Promise<PokemonEvolutionPokemon[]>;
}