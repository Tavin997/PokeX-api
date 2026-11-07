export const MAX_POKEMON_LEVEL = 100;
// Starters arrive at level 5, as in the games.
export const STARTER_LEVEL = 5;

export function calculateLevelFromExperience(experience: number): number {
	let level = 1;
	while (level < MAX_POKEMON_LEVEL && experience >= (level + 1) ** 3) {
		level += 1;
	}
	return level;
}

export function calculateBattleExperience(
	baseExperience: number,
	defeatedLevel: number,
	participantsStanding: number,
	multiplier: number,
): number {
	return Math.floor(
		(baseExperience * defeatedLevel * multiplier) / (7 * participantsStanding),
	);
}
