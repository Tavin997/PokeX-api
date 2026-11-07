import { MAX_POKEMON_LEVEL } from '../../../users/domain/entities/pokemon-experience';
import { getMapGym, RoguelikeMap } from './roguelike-map.entity';

// How far above the party's strongest Pokémon a wild Pokémon (or the boss) may be: a party that
// fell behind (XP split among many fighters) never meets a wall.
export const WILD_LEVELS_ABOVE_PARTY = 2;
export const BOSS_LEVELS_ABOVE_PARTY = 4;

// The gym's level band spread over the map: the first floor gets `wild.min`, the last battle floor
// (the rest floor comes between it and the boss) `wild.max`, and the boss its own level; all capped
// by the party's strongest Pokémon.
export function encounterLevel(map: RoguelikeMap, nodeId: string, topPartyLevel: number): number {
	const { levels } = getMapGym(map);
	const bossFloor = map.floors.find(({ nodes }) => nodes.some(({ id }) => id === map.bossNodeId));
	const floor = map.floors.find(({ nodes }) => nodes.some(({ id }) => id === nodeId));
	const isBoss = nodeId === map.bossNodeId;
	const lastWildFloor = Math.max(1, (bossFloor?.index ?? 3) - 2);
	const progress = Math.min(1, Math.max(0, ((floor?.index ?? 1) - 1) / Math.max(1, lastWildFloor - 1)));
	const bandLevel = isBoss
		? levels.boss
		: levels.wild.min + Math.round((levels.wild.max - levels.wild.min) * progress);
	const cap = topPartyLevel + (isBoss ? BOSS_LEVELS_ABOVE_PARTY : WILD_LEVELS_ABOVE_PARTY);
	return Math.min(MAX_POKEMON_LEVEL, Math.max(1, Math.min(bandLevel, cap)));
}

// The strongest party member's level, the reference for the cap above.
export function topPartyLevel(party: Array<{ level: number }>): number {
	return party.reduce((top, { level }) => Math.max(top, level), 1);
}
