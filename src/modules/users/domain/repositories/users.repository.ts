import { Pokemon, Prisma, User, UserPokemon } from '@prisma/client';

type PokemonWithEvolutionRelations = Prisma.PokemonGetPayload<{
	include: {
		evolutionsFrom: {
			include: {
				toPokemon: {
					select: {
						id: true;
						name: true;
						frontSpriteUrl: true;
						backSpriteUrl: true;
						types: true;
						stats: true;
					};
				};
			};
		};
	};
}>;
type PokemonEvolutionSummary = Pick<
	Pokemon,
	'id' | 'name' | 'frontSpriteUrl' | 'backSpriteUrl' | 'types' | 'stats'
>;
type PokemonWithEvolutions = Omit<PokemonWithEvolutionRelations, 'evolutionsFrom'> & {
	evolutions: PokemonEvolutionSummary[];
};
export type UserPokemonWithPokemon = Prisma.UserPokemonGetPayload<{
	include: { pokemon: true };
}>;
export type UserPokemonWithEvolutions = Omit<UserPokemonWithPokemon, 'pokemon'> & {
	pokemon: PokemonWithEvolutions;
};
export type PokemonHealth = UserPokemonWithPokemon;

export abstract class UsersRepository {
	abstract findById(userId: string): Promise<User | null>;
	abstract assignStarterPokemon(userId: string, pokemonId: number): Promise<User>;
	abstract findPokemon(userId: string): Promise<UserPokemonWithEvolutions[]>;
	abstract findParty(userId: string): Promise<UserPokemonWithEvolutions[]>;
	abstract findPokedex(userId: string): Promise<
		Array<{
			pokemonId: number;
			name: string;
			frontSpriteUrl: string | null;
			backSpriteUrl: string | null;
			types: unknown;
			stats: unknown;
			evolutions: PokemonEvolutionSummary[];
			seen: boolean;
			caught: boolean;
		}>
	>;
	abstract addPokemonToCollection(userId: string, pokemonId: number): Promise<{ id: string; userId: string; pokemonId: number; inParty: boolean; partySlot: number | null; experience: number; level: number }>;
	abstract addPokemonToParty(userId: string, userPokemonId: string): Promise<UserPokemon>;
	abstract removePokemonFromParty(userId: string, userPokemonId: string): Promise<UserPokemon>;
}