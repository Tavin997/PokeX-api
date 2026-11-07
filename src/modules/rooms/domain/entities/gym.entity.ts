export interface Gym {
	number: number;
	leader: string;
	city: string;
	type: string;
	badge: string;
	// Wild levels go from `wild.min` on the first floor to `wild.max` before the boss (levels in the
	// spirit of FireRed, tuned to how fast a campaign party grows).
	levels: { wild: { min: number; max: number }; boss: number };
}

export const GYMS: readonly Gym[] = [
	{ number: 1, leader: 'Brock', city: 'Pewter City', type: 'rock', badge: 'Boulder', levels: { wild: { min: 3, max: 12 }, boss: 14 } },
	{ number: 2, leader: 'Misty', city: 'Cerulean City', type: 'water', badge: 'Cascade', levels: { wild: { min: 12, max: 18 }, boss: 21 } },
	{ number: 3, leader: 'Lt. Surge', city: 'Vermilion City', type: 'electric', badge: 'Thunder', levels: { wild: { min: 18, max: 24 }, boss: 26 } },
	{ number: 4, leader: 'Erika', city: 'Celadon City', type: 'grass', badge: 'Rainbow', levels: { wild: { min: 23, max: 29 }, boss: 32 } },
	{ number: 5, leader: 'Koga', city: 'Fuchsia City', type: 'poison', badge: 'Soul', levels: { wild: { min: 28, max: 35 }, boss: 38 } },
	{ number: 6, leader: 'Sabrina', city: 'Saffron City', type: 'psychic', badge: 'Marsh', levels: { wild: { min: 33, max: 40 }, boss: 43 } },
	{ number: 7, leader: 'Blaine', city: 'Cinnabar Island', type: 'fire', badge: 'Volcano', levels: { wild: { min: 38, max: 45 }, boss: 48 } },
	{ number: 8, leader: 'Giovanni', city: 'Viridian City', type: 'ground', badge: 'Earth', levels: { wild: { min: 43, max: 50 }, boss: 55 } },
];

export const GYM_TYPES = new Set(GYMS.map(({ type }) => type));

export function findGym(gymNumber: number): Gym | undefined {
	return GYMS.find(({ number }) => number === gymNumber);
}

export const FIRST_GYM_BATTLES = 10;
export const EXTRA_BATTLES_PER_GYM = 2;

// Battles on any path: 10 in gym 1, 12 in gym 2... 24 in gym 8.
export function minimumBattles(gym: Gym): number {
	return FIRST_GYM_BATTLES + (gym.number - 1) * EXTRA_BATTLES_PER_GYM;
}
