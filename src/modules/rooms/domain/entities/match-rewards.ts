import { OnlineMatchEndReason } from '@prisma/client';

export const BATTLE_VICTORY_COINS = 10;
export const BOSS_VICTORY_COINS = 30;
export const CAMPAIGN_VICTORY_COINS = 100;
// Poké Balls a campaign starts with; each capture attempt spends one.
export const STARTING_POKE_BALLS = 2;
// Campaign battles give the party twice the games' XP: a run is much shorter than a route, and the
// gym's levels assume a party that grew at this pace.
export const CAMPAIGN_EXPERIENCE_MULTIPLIER = 2;

export const ONLINE_VICTORY_EXPERIENCE = 50;
export const ONLINE_DEFEAT_EXPERIENCE = 15;

export interface OnlineMatchExperience {
	winner: number;
	loser: number;
}

// A match decided before any turn resolves gives no XP, so a forfeit cannot be farmed.
export function calculateOnlineMatchExperience(
	endReason: OnlineMatchEndReason,
	turnsPlayed: number,
): OnlineMatchExperience {
	if (turnsPlayed === 0) {
		return { winner: 0, loser: 0 };
	}
	return {
		winner: ONLINE_VICTORY_EXPERIENCE,
		loser: endReason === 'KNOCKOUT' ? ONLINE_DEFEAT_EXPERIENCE : 0,
	};
}
