import {
	CampaignHistory,
	CampaignResult,
	PokemonCondition,
	Prisma,
	UserMapProgress,
	UserPokemon,
} from '@prisma/client';
import { StatTable } from '../../../battles/domain/battle-stats';
import { UserPokemonWithPokemon } from '../../../users/domain/repositories/users.repository';

export type CampaignFinishResult =
	| { status: 'FINISHED'; history: CampaignHistory }
	| { status: 'NOT_FOUND' }
	| { status: 'NOT_COMPLETE' }
	| { status: 'NOT_DEFEATED' };
export type BattleExperienceAward = {
	userPokemonId: string;
	experience: number;
};
// `battleStats` are the attributes at the Pokémon's level (`hp` is the maximum HP).
export type CampaignPartyPokemon = UserPokemonWithPokemon & { battleStats: StatTable };
export interface EvolvedSpecies {
	id: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	types: unknown;
}
// One evolution step of a Pokémon that reached its drawn level (a big level jump may bring two).
export interface PokemonEvolutionEvent {
	userPokemonId: string;
	level: number;
	from: EvolvedSpecies;
	to: EvolvedSpecies;
}
// Saved battle update; `evolutions` lists the Pokémon that evolved with the XP of a victory.
export interface BattleUpdateResult {
	evolutions: PokemonEvolutionEvent[];
}
export type BattleCaptureResolution =
	| { status: 'NOT_AVAILABLE' }
	| { status: 'FAILED' }
	// `alreadyOwned`: the trainer already had this species; the capture still adds a new Pokémon.
	// A Pokémon captured past its drawn levels arrives already evolved (`evolutions`).
	| { status: 'CAPTURED'; pokemon: UserPokemon; alreadyOwned: boolean; evolutions: PokemonEvolutionEvent[] };

export abstract class UserMapRepository {
	abstract findByUserId(userId: string): Promise<UserMapProgress | null>;

	abstract createFresh(
		userId: string,
		map: Prisma.InputJsonValue,
		party: Prisma.InputJsonValue,
		startedAt: Date,
		expiresAt: Date,
	): Promise<UserMapProgress>;

	abstract finishCampaign(
		userId: string,
		result: CampaignResult,
		finishedAt: Date,
	): Promise<CampaignFinishResult>;

	abstract findHistory(userId: string): Promise<CampaignHistory[]>;

	abstract findBadges(userId: string): Promise<Array<{ gym: number; earnedAt: Date }>>;

	abstract restorePartyHealth(userId: string): Promise<void>;

	abstract finishExpired(now: Date): Promise<number>;

	abstract startProgress(userId: string, nodeId: string): Promise<boolean>;

	abstract advanceProgress(
		userId: string,
		expectedCurrentNodeId: string,
		nodeId: string,
		visitedNodeIds: string[],
		encounterPokemonId: number | null,
		healParty: boolean,
	): Promise<boolean>;

	abstract findPartyPokemon(
		userId: string,
		userPokemonId: string,
	): Promise<CampaignPartyPokemon | null>;

	abstract findParty(userId: string): Promise<CampaignPartyPokemon[]>;

	abstract startBattle(
		userId: string,
		battleState: Prisma.InputJsonValue,
		playerPokemonId: string,
		playerCurrentHp: number,
	): Promise<boolean>;

	abstract updateBattle(
		userId: string,
		expectedTurn: number,
		battleState: Prisma.InputJsonValue | null,
		pokemonId: string,
		currentHp: number,
		experienceAwards?: BattleExperienceAward[],
		pendingCapture?: { pokemonId: number; level: number } | null,
		coinsAwarded?: number,
		// Sleep, poison... of the Pokémon that fought, kept until a HEAL node or the end of the campaign.
		playerCondition?: { status: PokemonCondition | null; sleepTurns: number | null },
	): Promise<BattleUpdateResult | null>;

	abstract resolvePendingCapture(
		userId: string,
		captureSucceeded: boolean,
		expectedPokemonId: number,
	): Promise<BattleCaptureResolution>;
}
