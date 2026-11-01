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

export interface TrainerRankingEntry {
	id: string;
	username: string;
	createdAt: Date;
	pokedexCount: number;
	averagePokemonLevel: number;
}

export interface TrainerRankingPage {
	total: number;
	trainers: TrainerRankingEntry[];
}

export interface RankedTrainerProfile extends TrainerRankingEntry {
	position: number;
	party: UserPokemonWithEvolutions[];
}

export abstract class UsersRepository {
	abstract findById(userId: string): Promise<User | null>;
	abstract findTrainerRanking(page: number, pageSize: number): Promise<TrainerRankingPage>;
	abstract findRankedTrainerProfile(userId: string): Promise<RankedTrainerProfile | null>;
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
	abstract addPokemonToParty(userId: string, userPokemonId: string): Promise<UserPokemon>;
	abstract removePokemonFromParty(userId: string, userPokemonId: string): Promise<UserPokemon>;
}