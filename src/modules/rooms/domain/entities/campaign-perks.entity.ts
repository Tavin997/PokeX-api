import { PokemonRarity } from '@prisma/client';
import { randomInt } from 'node:crypto';

// Advantages a SHOP node offers: three are drawn and the player takes one, for free.
export const SHOP_PERKS = [
	'POKE_BALLS',
	'GREAT_BALL',
	'MASTER_BALL',
	'FULL_RESTORE',
	'REVIVE',
	'RARE_CANDY',
	'LUCKY_EGG',
	'AMULET_COIN',
	'LEFTOVERS',
	'FOCUS_BAND',
	'PROTEIN',
	'RARE_INCENSE',
] as const;
export type ShopPerk = (typeof SHOP_PERKS)[number];

export const SHOP_OFFER_SIZE = 3;
export const POKE_BALL_PACK = 2;
// Points added to the drawn capture chance.
export const GREAT_BALL_BONUS = 15;
export const RARE_CANDY_LEVELS = 2;
export const LUCKY_EGG_MULTIPLIER = 1.5;
export const AMULET_COIN_MULTIPLIER = 2;
export const RARE_INCENSE_ENCOUNTERS = 3;

// The Master Ball shows up less often than the others.
const SHOP_PERK_WEIGHTS: Record<ShopPerk, number> = {
	POKE_BALLS: 4,
	GREAT_BALL: 4,
	MASTER_BALL: 1,
	FULL_RESTORE: 4,
	REVIVE: 4,
	RARE_CANDY: 4,
	LUCKY_EGG: 4,
	AMULET_COIN: 4,
	LEFTOVERS: 4,
	FOCUS_BAND: 4,
	PROTEIN: 4,
	RARE_INCENSE: 4,
};

// Perks that last until the campaign ends; once taken they leave later shops.
export interface CampaignPerks {
	luckyEgg?: boolean;
	amuletCoin?: boolean;
	leftovers?: boolean;
	focusBand?: boolean;
	protein?: boolean;
	// Encounters still boosted by the Rare Incense.
	rareIncenseEncounters?: number;
}

const LASTING_PERK_FLAGS: Partial<Record<ShopPerk, keyof CampaignPerks>> = {
	LUCKY_EGG: 'luckyEgg',
	AMULET_COIN: 'amuletCoin',
	LEFTOVERS: 'leftovers',
	FOCUS_BAND: 'focusBand',
	PROTEIN: 'protein',
};

export interface ShopOffer {
	nodeId: string;
	options: ShopPerk[];
	chosen: ShopPerk | null;
}

export function isShopPerk(value: unknown): value is ShopPerk {
	return typeof value === 'string' && (SHOP_PERKS as readonly string[]).includes(value);
}

export function readCampaignPerks(value: unknown): CampaignPerks {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return {};
	}
	const stored = value as Record<string, unknown>;
	const perks: CampaignPerks = {};
	for (const flag of Object.values(LASTING_PERK_FLAGS)) {
		if (flag && stored[flag] === true) {
			Object.assign(perks, { [flag]: true });
		}
	}
	if (typeof stored.rareIncenseEncounters === 'number' && stored.rareIncenseEncounters > 0) {
		perks.rareIncenseEncounters = stored.rareIncenseEncounters;
	}
	return perks;
}

export function readShopOffer(value: unknown): ShopOffer | null {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return null;
	}
	const offer = value as Record<string, unknown>;
	if (
		typeof offer.nodeId !== 'string' ||
		!Array.isArray(offer.options) ||
		!offer.options.every(isShopPerk) ||
		!(offer.chosen === null || isShopPerk(offer.chosen))
	) {
		return null;
	}
	return { nodeId: offer.nodeId, options: offer.options, chosen: offer.chosen };
}

// Draws distinct perks by weight, leaving out the lasting ones already taken.
export function drawShopOffer(perks: CampaignPerks, draw: (max: number) => number = randomInt): ShopPerk[] {
	const pool = SHOP_PERKS.filter((perk) => {
		const flag = LASTING_PERK_FLAGS[perk];
		return !flag || !perks[flag];
	});
	const offer: ShopPerk[] = [];
	while (offer.length < SHOP_OFFER_SIZE && pool.length > 0) {
		const total = pool.reduce((sum, perk) => sum + SHOP_PERK_WEIGHTS[perk], 0);
		let selection = draw(total);
		const index = pool.findIndex((perk) => {
			selection -= SHOP_PERK_WEIGHTS[perk];
			return selection < 0;
		});
		offer.push(pool.splice(index, 1)[0]);
	}
	return offer;
}

// The lasting perk a choice turns on (null for the ones with an immediate effect).
export function lastingPerkFlag(perk: ShopPerk): keyof CampaignPerks | null {
	return LASTING_PERK_FLAGS[perk] ?? null;
}

// Rare Incense: integer multipliers of the rarity weights (the draw needs integers), so the rarer
// a species, the more its chance grows compared with the commons.
export const RARE_INCENSE_WEIGHT_MULTIPLIERS: Record<PokemonRarity, number> = {
	COMMON: 1,
	RARE: 2,
	SUPER_RARE: 4,
	EPIC: 6,
	MYTHICAL: 2,
	LEGENDARY: 2,
};
