import { OnlineMatchEndReason, Pokemon, Prisma, User, UserPokemon } from '@prisma/client';
import { StatPoints, StatTable } from '../../../battles/domain/battle-stats';

type PokemonWithEvolutionRelations = Prisma.PokemonGetPayload<{
	include: {
		evolutionsFrom: {
			include: {
				toPokemon: {
					select: {
						id: true;
						name: true;
						rarity: true;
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
	'id' | 'name' | 'rarity' | 'frontSpriteUrl' | 'backSpriteUrl' | 'types' | 'stats'
>;
type PokemonWithEvolutions = Omit<PokemonWithEvolutionRelations, 'evolutionsFrom'> & {
	// Evolutions never join the party; they unlock evolving the base Pokémon in battle.
	isEvolution: boolean;
	evolutions: PokemonEvolutionSummary[];
};
export type UserPokemonWithPokemon = Prisma.UserPokemonGetPayload<{
	include: { pokemon: true };
}>;
export type UserPokemonWithEvolutions = Omit<UserPokemonWithPokemon, 'pokemon' | 'statPoints'> & {
	pokemon: PokemonWithEvolutions;
	// Battle attributes at the current level and form (HP is the maximum HP).
	battleStats: StatTable;
	statPoints: StatPoints;
	availableStatPoints: number;
};
export type PokemonHealth = UserPokemonWithPokemon;

export interface TrainerRankingEntry {
	id: string;
	username: string;
	createdAt: Date;
	experience: number;
	level: number;
	pokedexCount: number;
	averagePokemonLevel: number;
	score: number;
}

export interface TrainerRankingPage {
	total: number;
	trainers: TrainerRankingEntry[];
}

export interface RankedTrainerProfile extends TrainerRankingEntry {
	position: number;
	party: UserPokemonWithEvolutions[];
}

export interface OnlineMatchRecord {
	id: string;
	winnerId: string | null;
	loserId: string | null;
	endReason: OnlineMatchEndReason;
	turns: number;
	winnerExperience: number;
	loserExperience: number;
	finishedAt: Date;
	winner: { id: string; username: string } | null;
	loser: { id: string; username: string } | null;
}

export abstract class UsersRepository {
	abstract findById(userId: string): Promise<User | null>;
	abstract findTrainerRanking(page: number, pageSize: number): Promise<TrainerRankingPage>;
	abstract findRankedTrainerProfile(userId: string): Promise<RankedTrainerProfile | null>;
	abstract findOnlineMatches(userId: string, limit: number): Promise<OnlineMatchRecord[]>;
	abstract assignStarterPokemon(userId: string, pokemonId: number): Promise<User>;
	abstract findPokemon(userId: string): Promise<UserPokemonWithEvolutions[]>;
	abstract findParty(userId: string): Promise<UserPokemonWithEvolutions[]>;
	abstract findPokedex(userId: string): Promise<
		Array<{
			pokemonId: number;
			name: string;
			rarity: Pokemon['rarity'];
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
	abstract movePartyPokemon(userId: string, userPokemonId: string, slot: number): Promise<void>;
	// Adds points the Pokémon earned by leveling up; applied points are final.
	abstract addStatPoints(userId: string, userPokemonId: string, points: StatPoints): Promise<void>;
}