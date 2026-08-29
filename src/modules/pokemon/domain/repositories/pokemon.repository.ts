import { Prisma } from '@prisma/client';

export type BasicPokemon = {
	id: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	types: Prisma.JsonValue;
	stats: Prisma.JsonValue;
};

export abstract class PokemonRepository {
	abstract findById(id: number): Promise<BasicPokemon | null>;

	abstract findRandomStarters(quantity: number): Promise<BasicPokemon[]>;
}