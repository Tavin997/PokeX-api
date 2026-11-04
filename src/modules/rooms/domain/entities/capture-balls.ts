// The balls a capture can use: the campaign's own (Poké Balls it starts with and the shop's) and
// the ones in the trainer's bag (bought at the shop or from other trainers).
export type CaptureBall = 'POKE_BALL' | 'GREAT_BALL' | 'ULTRA_BALL' | 'MASTER_BALL';

export const CAPTURE_BALLS: CaptureBall[] = ['POKE_BALL', 'GREAT_BALL', 'ULTRA_BALL', 'MASTER_BALL'];

// Item.name of each ball in the bag.
export const BALL_ITEM_NAMES: Record<CaptureBall, string> = {
	POKE_BALL: 'poke-ball',
	GREAT_BALL: 'great-ball',
	ULTRA_BALL: 'ultra-ball',
	MASTER_BALL: 'master-ball',
};

// Points added to the capture chance drawn for the species (the Master Ball never fails).
export const BALL_BONUS: Record<Exclude<CaptureBall, 'MASTER_BALL'>, number> = {
	POKE_BALL: 0,
	GREAT_BALL: 15,
	ULTRA_BALL: 30,
};

export const BALL_NAMES: Record<CaptureBall, string> = {
	POKE_BALL: 'Poké Bolas',
	GREAT_BALL: 'Grandes Bolas',
	ULTRA_BALL: 'Ultra Bolas',
	MASTER_BALL: 'Bolas Mestras',
};
