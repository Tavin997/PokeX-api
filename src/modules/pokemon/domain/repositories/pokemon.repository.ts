import { Prisma } from '@prisma/client';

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

	abstract findRandomBattleEncounter(): Promise<PokemonBattleEncounter | null>;

	abstract findBattleEncounterById(id: number): Promise<PokemonBattleEncounter | null>;
}