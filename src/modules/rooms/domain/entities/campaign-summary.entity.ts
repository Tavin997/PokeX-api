import { Prisma } from '@prisma/client';

export interface CampaignSummaryPokemon {
	userPokemonId: string;
	pokemonId: number;
	name: string;
	frontSpriteUrl: string | null;
	levelBefore: number;
	levelAfter: number;
	experience: number;
}

export interface CampaignSummaryCapture {
	userPokemonId: string;
	pokemonId: number;
	name: string;
	frontSpriteUrl: string | null;
	level: number;
}

// What a campaign earned, built when it finishes (any result) and stored in its history entry.
export interface CampaignSummary {
	// Includes the completion bonus on a victory.
	coins: number;
	battlesWon: number;
	// Badge earned on a victory; null otherwise.
	badge: string | null;
	party: CampaignSummaryPokemon[];
	captures: CampaignSummaryCapture[];
}

function isRecord(value: Prisma.JsonValue): value is Prisma.JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// `experienceData` maps userPokemonId -> experience earned in the campaign.
export function readCampaignExperience(value: Prisma.JsonValue): Record<string, number> {
	if (!isRecord(value)) {
		return {};
	}
	return Object.fromEntries(
		Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number'),
	);
}

export function addCampaignExperience(
	value: Prisma.JsonValue,
	awards: Array<{ userPokemonId: string; experience: number }>,
): Record<string, number> {
	const experience = readCampaignExperience(value);
	for (const award of awards) {
		experience[award.userPokemonId] = (experience[award.userPokemonId] ?? 0) + award.experience;
	}
	return experience;
}

// The party snapshot taken when the campaign started: the level each member had back then.
export function readStartingParty(value: Prisma.JsonValue): Array<{ id: string; level: number }> {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((member) =>
		isRecord(member) && typeof member.id === 'string' && typeof member.level === 'number'
			? [{ id: member.id, level: member.level }]
			: [],
	);
}
