export const MARKET_POKEMON_LEVEL = 5;
const PRICE_PER_BASE_EXPERIENCE = 2;

export function calculatePokemonPrice(baseExperience: number): number {
	return baseExperience * PRICE_PER_BASE_EXPERIENCE;
}
