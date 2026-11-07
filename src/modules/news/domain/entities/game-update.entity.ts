// A game version and what it brought ("Novidades" in the lobby). Kept in prisma/game-updates.json.
export const GAME_UPDATE_CHANGE_TYPES = ['NEW', 'IMPROVEMENT', 'FIX'] as const;
export type GameUpdateChangeType = (typeof GAME_UPDATE_CHANGE_TYPES)[number];

export interface GameUpdateChange {
	type: GameUpdateChangeType;
	text: string;
}

export interface GameUpdate {
	id: string;
	version: string;
	title: string;
	summary: string;
	changes: GameUpdateChange[];
	publishedAt: Date;
}

// Newest first; the panel loads more as the player scrolls.
export const DEFAULT_NEWS_LIMIT = 5;
export const MAX_NEWS_LIMIT = 20;

// The `changes` column is JSON: entries that do not have this shape are left out.
export function readGameUpdateChanges(value: unknown): GameUpdateChange[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.filter((change): change is GameUpdateChange =>
		typeof change === 'object' && change !== null &&
		(GAME_UPDATE_CHANGE_TYPES as readonly unknown[]).includes((change as GameUpdateChange).type) &&
		typeof (change as GameUpdateChange).text === 'string');
}
