export interface Gym {
	number: number;
	leader: string;
	city: string;
	type: string;
	badge: string;
}

export const GYMS: readonly Gym[] = [
	{ number: 1, leader: 'Brock', city: 'Pewter City', type: 'rock', badge: 'Boulder' },
	{ number: 2, leader: 'Misty', city: 'Cerulean City', type: 'water', badge: 'Cascade' },
	{ number: 3, leader: 'Lt. Surge', city: 'Vermilion City', type: 'electric', badge: 'Thunder' },
	{ number: 4, leader: 'Erika', city: 'Celadon City', type: 'grass', badge: 'Rainbow' },
	{ number: 5, leader: 'Koga', city: 'Fuchsia City', type: 'poison', badge: 'Soul' },
	{ number: 6, leader: 'Sabrina', city: 'Saffron City', type: 'psychic', badge: 'Marsh' },
	{ number: 7, leader: 'Blaine', city: 'Cinnabar Island', type: 'fire', badge: 'Volcano' },
	{ number: 8, leader: 'Giovanni', city: 'Viridian City', type: 'ground', badge: 'Earth' },
];

export const BATTLES_PER_GYM = 10;

export const GYM_TYPES = new Set(GYMS.map(({ type }) => type));

export function findGym(gymNumber: number): Gym | undefined {
	return GYMS.find(({ number }) => number === gymNumber);
}

// Gym 1 needs 10 battles on any path, and each later gym 10 more.
export function minimumBattles(gym: Gym): number {
	return gym.number * BATTLES_PER_GYM;
}
