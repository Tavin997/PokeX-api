import { PokemonRarity } from '@prisma/client';
import { randomInt } from 'node:crypto';

export interface RarityRule {
	// Percent window; each capture attempt draws its chance inside it.
	captureChance: { min: number; max: number };
	encounterWeight: number;
	bossWeight: number;
	minGym: number;
	bossOnly: boolean;
}

export const RARITY_RULES: Record<PokemonRarity, RarityRule> = {
	COMMON: { captureChance: { min: 45, max: 60 }, encounterWeight: 55, bossWeight: 10, minGym: 1, bossOnly: false },
	RARE: { captureChance: { min: 30, max: 45 }, encounterWeight: 28, bossWeight: 25, minGym: 1, bossOnly: false },
	SUPER_RARE: { captureChance: { min: 20, max: 30 }, encounterWeight: 12, bossWeight: 35, minGym: 1, bossOnly: false },
	EPIC: { captureChance: { min: 10, max: 20 }, encounterWeight: 5, bossWeight: 22, minGym: 4, bossOnly: false },
	MYTHICAL: { captureChance: { min: 3, max: 7 }, encounterWeight: 0, bossWeight: 5, minGym: 4, bossOnly: true },
	LEGENDARY: { captureChance: { min: 1, max: 5 }, encounterWeight: 0, bossWeight: 3, minGym: 4, bossOnly: true },
};

export function drawCaptureChance(rarity: PokemonRarity): number {
	const { min, max } = RARITY_RULES[rarity].captureChance;
	return randomInt(min, max + 1);
}
