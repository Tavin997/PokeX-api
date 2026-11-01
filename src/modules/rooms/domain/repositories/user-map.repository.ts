import { CampaignHistory, CampaignResult, Prisma, UserMapProgress } from '@prisma/client';
import {
	PokemonHealth,
	UserPokemonWithPokemon,
} from '../../../users/domain/repositories/users.repository';

export type CampaignFinishResult = 'FINISHED' | 'NOT_FOUND' | 'NOT_COMPLETE';
export type BattleExperienceAward = {
	userPokemonId: string;
	experience: number;
};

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

	abstract restorePartyHealth(userId: string): Promise<void>;

	abstract deleteExpired(now: Date): Promise<number>;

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
	): Promise<boolean>;
}
