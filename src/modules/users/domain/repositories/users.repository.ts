import { Item, Move, OnlineMatchEndReason, Pokemon, Prisma, User, UserPokemon } from '@prisma/client';
import { StatTable } from '../../../battles/domain/battle-stats';
import { CollectionQuery } from '../entities/collection-query';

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
	// True for species reached by evolving (informational: any species can join the party).
	isEvolution: boolean;
	evolutions: PokemonEvolutionSummary[];
};
export type UserPokemonWithPokemon = Prisma.UserPokemonGetPayload<{
	include: { pokemon: true };
}>;
export type MoveSummary = Pick<Move, 'id' | 'name' | 'type' | 'power' | 'accuracy' | 'pp' | 'damageClass'>;
export type HeldItemSummary = Pick<Item, 'id' | 'name' | 'displayName' | 'description' | 'spriteUrl'>;
export type UserPokemonWithEvolutions = Omit<UserPokemonWithPokemon, 'pokemon' | 'firstEvolutionLevel' | 'secondEvolutionLevel'> & {
	pokemon: PokemonWithEvolutions;
	// Battle attributes at the current level (HP is the maximum HP).
	battleStats: StatTable;
	// The moves used in battle (up to four) and every move it has learned.
	moves: MoveSummary[];
	knownMoves: MoveSummary[];
	heldItem: HeldItemSummary | null;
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

// One page of the trainer's collection and how many Pokémon match the filter in all.
export interface UserPokemonPage {
	total: number;
	pokemon: UserPokemonWithEvolutions[];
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
	abstract findPokemonPage(userId: string, query: CollectionQuery): Promise<UserPokemonPage>;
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
	// Chooses the battle moves among the learned ones.
	abstract setBattleMoves(userId: string, userPokemonId: string, moveIds: number[]): Promise<UserPokemonWithEvolutions>;
}