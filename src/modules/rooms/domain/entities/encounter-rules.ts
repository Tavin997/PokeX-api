import { PokemonRarity } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { RARITY_RULES } from '../../../pokemon/domain/entities/pokemon-rarity';
import { RARE_INCENSE_WEIGHT_MULTIPLIERS } from './campaign-perks.entity';
import { Gym, GYM_TYPES } from './gym.entity';

export type EncounterNodeType = 'BATTLE' | 'EVENT' | 'BOSS';

export interface EncounterCandidate {
	id: number;
	types: unknown;
	rarity: PokemonRarity;
}

function hasType(candidate: EncounterCandidate, type: string): boolean {
	return Array.isArray(candidate.types) && candidate.types.includes(type);
}

// Battle and boss nodes only use the gym's type; event nodes use the species no gym covers.
export function filterEncounterPool(
	candidates: EncounterCandidate[],
	gym: Gym,
	nodeType: EncounterNodeType,
): EncounterCandidate[] {
	return candidates.filter((candidate) => {
		const rule = RARITY_RULES[candidate.rarity];
		if (rule.minGym > gym.number || (rule.bossOnly && nodeType !== 'BOSS')) {
			return false;
		}
		return nodeType === 'EVENT'
			? ![...GYM_TYPES].some((type) => hasType(candidate, type))
			: hasType(candidate, gym.type);
	});
}

// Draws a rarity by weight among the rarities present in the pool, then a species of it.
// The Rare Incense (`incense`) favors the rarer species.
export function pickEncounterSpecies(
	candidates: EncounterCandidate[],
	gym: Gym,
	nodeType: EncounterNodeType,
	incense = false,
): number | null {
	const pool = filterEncounterPool(candidates, gym, nodeType);
	const byRarity = new Map<PokemonRarity, EncounterCandidate[]>();
	for (const candidate of pool) {
		byRarity.set(candidate.rarity, [...(byRarity.get(candidate.rarity) ?? []), candidate]);
	}
	const weighted = [...byRarity.entries()]
		.map(([rarity, species]) => ({
			species,
			weight: (nodeType === 'BOSS' ? RARITY_RULES[rarity].bossWeight : RARITY_RULES[rarity].encounterWeight)
				* (incense ? RARE_INCENSE_WEIGHT_MULTIPLIERS[rarity] : 1),
		}))
		.filter(({ weight }) => weight > 0);
	const totalWeight = weighted.reduce((total, { weight }) => total + weight, 0);
	if (totalWeight === 0) {
		return null;
	}

	let selection = randomInt(totalWeight);
	for (const { species, weight } of weighted) {
		if (selection < weight) {
			return species[randomInt(species.length)].id;
		}
		selection -= weight;
	}
	return null;
}
