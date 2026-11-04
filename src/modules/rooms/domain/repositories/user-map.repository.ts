import {
	CampaignHistory,
	CampaignResult,
	PokemonCondition,
	Prisma,
	UserMapProgress,
	UserPokemon,
} from '@prisma/client';
import { StatTable } from '../../../battles/domain/battle-stats';
import { CampaignPerks, ShopOffer, ShopPerk } from '../entities/campaign-perks.entity';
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
export type CaptureBall = 'POKE_BALL' | 'GREAT_BALL' | 'MASTER_BALL';
export interface BallCounts {
	pokeBalls: number;
	greatBalls: number;
	masterBalls: number;
}
export type BattleCaptureResolution =
	| { status: 'NOT_AVAILABLE' }
	| { status: 'NO_BALL' }
	// `balls`: the ones left after this attempt.
	| { status: 'FAILED'; balls: BallCounts }
	// `alreadyOwned`: the trainer already had this species; the capture still adds a new Pokémon.
	// A Pokémon captured past its drawn levels arrives already evolved (`evolutions`).
	| { status: 'CAPTURED'; pokemon: UserPokemon; alreadyOwned: boolean; evolutions: PokemonEvolutionEvent[]; balls: BallCounts };
export type PerkChoiceResult =
	| { status: 'APPLIED'; progress: UserMapProgress; evolutions: PokemonEvolutionEvent[] }
	// No open offer at the current node (not a shop, already left, or a battle in progress).
	| { status: 'UNAVAILABLE' }
	| { status: 'NOT_OFFERED' }
	| { status: 'ALREADY_CHOSEN' }
	// Rare Candy needs a party Pokémon below level 100.
	| { status: 'POKEMON_REQUIRED' }
	| { status: 'POKEMON_NOT_IN_PARTY' }
	| { status: 'MAX_LEVEL' };
// Saved together with the move to a new node: the shop drawn there (null clears the previous one) and
// the perks after spending a Rare Incense encounter.
export interface NodeEntryUpdate {
	shopOffer: ShopOffer | null;
	perks?: CampaignPerks;
}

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
		update?: NodeEntryUpdate,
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
		ball?: CaptureBall,
	): Promise<BattleCaptureResolution>;

	// Takes one of the perks offered at the current SHOP node and applies it.
	abstract choosePerk(
		userId: string,
		nodeId: string,
		perk: ShopPerk,
		userPokemonId: string | null,
	): Promise<PerkChoiceResult>;
}
