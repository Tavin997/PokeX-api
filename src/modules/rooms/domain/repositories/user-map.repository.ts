import { CampaignHistory, CampaignResult, Pokemon, Prisma, UserMapProgress, UserPokemon } from '@prisma/client';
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
// `pokemon` is the form used in the campaign (the evolution, when the Pokémon evolved).
export type CampaignPartyPokemon = UserPokemonWithPokemon & { basePokemon: Pokemon };
export type CampaignEvolutionResult = 'EVOLVED' | 'NOT_OWNED' | 'CONFLICT';
export type BattleCaptureResolution =
	| { status: 'NOT_AVAILABLE' }
	| { status: 'FAILED' }
	| { status: 'CAPTURED'; pokemon: UserPokemon; alreadyOwned: boolean };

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
	): Promise<boolean>;

	// Evolves the active Pokémon until the campaign ends, restoring its HP to the new maximum.
	abstract evolveBattlePokemon(
		userId: string,
		expectedTurn: number,
		battleState: Prisma.InputJsonValue,
		userPokemonId: string,
		expectedFormId: number | null,
		formPokemonId: number,
		currentHp: number,
	): Promise<CampaignEvolutionResult>;

	abstract resolvePendingCapture(
		userId: string,
		captureSucceeded: boolean,
		expectedPokemonId: number,
	): Promise<BattleCaptureResolution>;
}
