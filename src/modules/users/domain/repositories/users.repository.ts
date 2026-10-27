import { Prisma, User, UserPokemon } from '@prisma/client';

export type UserPokemonWithPokemon = Prisma.UserPokemonGetPayload<{
	include: { pokemon: true };
}>;
export type PokemonHealth = UserPokemonWithPokemon;

export abstract class UsersRepository {
	abstract findById(userId: string): Promise<User | null>;
	abstract assignStarterPokemon(userId: string, pokemonId: number): Promise<User>;
	abstract findPokemon(userId: string): Promise<UserPokemonWithPokemon[]>;
	abstract findParty(userId: string): Promise<UserPokemonWithPokemon[]>;
	abstract findPokedex(userId: string): Promise<
		Array<{
			pokemonId: number;
			name: string;
			frontSpriteUrl: string | null;
			backSpriteUrl: string | null;
			types: unknown;
			stats: unknown;
			seen: boolean;
			caught: boolean;
		}>
	>;
	abstract addPokemonToCollection(userId: string, pokemonId: number): Promise<{ id: string; userId: string; pokemonId: number; inParty: boolean; partySlot: number | null; experience: number; level: number }>;
	abstract addPokemonToParty(userId: string, userPokemonId: string): Promise<UserPokemon>;
	abstract removePokemonFromParty(userId: string, userPokemonId: string): Promise<UserPokemon>;
}