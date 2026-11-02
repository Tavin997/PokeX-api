export const EXPERIENCE_PER_TRAINER_LEVEL = 100;

export function calculateTrainerLevel(experience: number): number {
	return Math.floor(experience / EXPERIENCE_PER_TRAINER_LEVEL) + 1;
}

export function experienceToNextTrainerLevel(experience: number): number {
	return EXPERIENCE_PER_TRAINER_LEVEL - (experience % EXPERIENCE_PER_TRAINER_LEVEL);
}

export const RANKING_POKEDEX_WEIGHT = 10;
export const RANKING_LEVEL_WEIGHT = 25;
