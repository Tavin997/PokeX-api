import {
	CampaignHistory,
	CampaignResult,
	Item,
	PokemonCondition,
	Prisma,
	UserMapProgress,
	UserPokemon,
} from '@prisma/client';
import { StatTable } from '../../../battles/domain/battle-stats';
import { CampaignPerks, ShopOffer, ShopPerk } from '../entities/campaign-perks.entity';
import { CaptureBall } from '../entities/capture-balls';
import {
	LearnedMoveEvent,
	PokemonEvolutionEvent,
} from '../../../pokemon/domain/entities/pokemon-progress';

export type { CaptureBall } from '../entities/capture-balls';
export type {
	EvolvedSpecies,
	LearnedMoveEvent,
	PokemonEvolutionEvent,
} from '../../../pokemon/domain/entities/pokemon-progress';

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
export type CampaignPartyPokemon = Prisma.UserPokemonGetPayload<{
	include: { pokemon: true; heldItem: true };
}> & { battleStats: StatTable };
// Saved battle update: the Pokémon that evolved or learned moves with the XP of a victory.
export interface BattleUpdateResult {
	evolutions: PokemonEvolutionEvent[];
	learnedMoves: LearnedMoveEvent[];
}
// Balls the trainer can throw: the campaign's plus the bag's.
export interface BallCounts {
	pokeBalls: number;
	greatBalls: number;
	ultraBalls: number;
	masterBalls: number;
}
// An item used in battle instead of a move: spent from the bag together with the turn. `target`
// is set when it went to a party Pokémon other than the one fighting.
export interface BattleItemUse {
	itemId: number;
	target?: { userPokemonId: string; currentHp: number; status: PokemonCondition | null };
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
	| { status: 'APPLIED'; progress: UserMapProgress; evolutions: PokemonEvolutionEvent[]; learnedMoves: LearnedMoveEvent[] }
	// No open offer at the current node (not a shop, already left, or a battle in progress).
	| { status: 'UNAVAILABLE' }
	| { status: 'NOT_OFFERED' }
	| { status: 'ALREADY_CHOSEN' }
	// Rare Candy needs a party Pokémon below level 100.
	| { status: 'POKEMON_REQUIRED' }
	| { status: 'POKEMON_NOT_IN_PARTY' }
	| { status: 'MAX_LEVEL' };
// Saved together with the move to a new node: the shop drawn there (null clears the previous one),
// the perks after spending a Rare Incense encounter and the level of the wild Pokémon met there.
export interface NodeEntryUpdate {
	shopOffer: ShopOffer | null;
	perks?: CampaignPerks;
	encounterLevel?: number;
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
		itemUse?: BattleItemUse | null,
	): Promise<BattleUpdateResult | null>;

	// The balls the trainer can throw in this campaign (campaign + bag).
	abstract findBallCounts(userId: string): Promise<BallCounts>;

	// A stack of the trainer's bag, with the item.
	abstract findBagItem(userId: string, itemId: number): Promise<{ item: Item; quantity: number } | null>;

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
