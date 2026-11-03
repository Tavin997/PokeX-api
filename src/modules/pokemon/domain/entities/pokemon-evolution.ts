import { randomInt } from 'node:crypto';

// Each Pokémon draws two levels when it is created: the first evolution happens on reaching a
// level between 15 and 25, the second between 26 and 50. Reaching the drawn level is mandatory.
export const FIRST_EVOLUTION_LEVELS = { min: 15, max: 25 } as const;
export const SECOND_EVOLUTION_LEVELS = { min: 26, max: 50 } as const;

export interface EvolutionLevels {
	firstEvolutionLevel: number;
	secondEvolutionLevel: number;
}

export interface EvolutionLink {
	fromPokemonId: number;
	toPokemonId: number;
}

type Draw = (min: number, maxExclusive: number) => number;

const drawInt: Draw = (min, maxExclusive) => randomInt(min, maxExclusive);

export function rollEvolutionLevels(draw: Draw = drawInt): EvolutionLevels {
	return {
		firstEvolutionLevel: draw(FIRST_EVOLUTION_LEVELS.min, FIRST_EVOLUTION_LEVELS.max + 1),
		secondEvolutionLevel: draw(SECOND_EVOLUTION_LEVELS.min, SECOND_EVOLUTION_LEVELS.max + 1),
	};
}

// 0 for a base species, 1 for its evolution, 2 for the evolution of an evolution.
export function evolutionStage(pokemonId: number, links: EvolutionLink[]): number {
	const previous = (id: number) => links.find(({ toPokemonId }) => toPokemonId === id);
	let stage = 0;
	let link = previous(pokemonId);
	while (link && stage < 10) {
		stage += 1;
		link = previous(link.fromPokemonId);
	}
	return stage;
}

// Species the Pokémon evolves into at this level, in order (empty when it does not evolve).
// A level past both drawn levels evolves twice; branching species (Eevee) pick a random branch.
export function resolveEvolutions(
	pokemonId: number,
	level: number,
	levels: EvolutionLevels,
	links: EvolutionLink[],
	pick: (count: number) => number = (count) => randomInt(count),
): number[] {
	const reached: number[] = [];
	let current = pokemonId;
	for (;;) {
		const options = links.filter(({ fromPokemonId }) => fromPokemonId === current);
		if (options.length === 0) {
			return reached;
		}
		const stage = evolutionStage(current, links);
		const requiredLevel = stage === 0
			? levels.firstEvolutionLevel
			: stage === 1
				? levels.secondEvolutionLevel
				: Number.POSITIVE_INFINITY;
		if (level < requiredLevel) {
			return reached;
		}
		current = options[pick(options.length)].toPokemonId;
		reached.push(current);
	}
}
