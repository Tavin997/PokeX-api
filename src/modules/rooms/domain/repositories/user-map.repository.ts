import { CampaignHistory, CampaignResult, Prisma, UserMapProgress, UserPokemon } from '@prisma/client';
import {
	PokemonHealth,
	UserPokemonWithPokemon,
} from '../../../users/domain/repositories/users.repository';

export type CampaignFinishResult = 'FINISHED' | 'NOT_FOUND' | 'NOT_COMPLETE' | 'NOT_DEFEATED';
export type BattleExperienceAward = {
	userPokemonId: string;
	experience: number;
};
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
	): Promise<PokemonHealth | null>;

	abstract findParty(userId: string): Promise<UserPokemonWithPokemon[]>;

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

	abstract resolvePendingCapture(
		userId: string,
		captureSucceeded: boolean,
		expectedPokemonId: number,
	): Promise<BattleCaptureResolution>;
}
