// The levels drawn for a Pokémon's evolutions stay on the server: evolving is a surprise for the trainer.
export function hideEvolutionLevels<T extends { firstEvolutionLevel: number; secondEvolutionLevel: number }>(
	{ firstEvolutionLevel: _first, secondEvolutionLevel: _second, ...pokemon }: T,
): Omit<T, 'firstEvolutionLevel' | 'secondEvolutionLevel'> {
	return pokemon;
}
