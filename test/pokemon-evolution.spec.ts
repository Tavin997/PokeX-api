import {
	evolutionStage,
	resolveEvolutions,
	rollEvolutionLevels,
} from '../src/modules/pokemon/domain/entities/pokemon-evolution';

const links = [
	{ fromPokemonId: 1, toPokemonId: 2 },
	{ fromPokemonId: 2, toPokemonId: 3 },
	{ fromPokemonId: 25, toPokemonId: 26 },
	{ fromPokemonId: 133, toPokemonId: 134 },
	{ fromPokemonId: 133, toPokemonId: 135 },
	{ fromPokemonId: 133, toPokemonId: 136 },
];
const levels = { firstEvolutionLevel: 18, secondEvolutionLevel: 34 };
const first = () => 0;

describe('level-based evolution', () => {
	it('draws the first evolution level in 15–25 and the second in 26–50', () => {
		expect(rollEvolutionLevels((min) => min)).toEqual({ firstEvolutionLevel: 15, secondEvolutionLevel: 26 });
		expect(rollEvolutionLevels((_, maxExclusive) => maxExclusive - 1))
			.toEqual({ firstEvolutionLevel: 25, secondEvolutionLevel: 50 });
		for (let attempt = 0; attempt < 200; attempt += 1) {
			const drawn = rollEvolutionLevels();
			expect(drawn.firstEvolutionLevel).toBeGreaterThanOrEqual(15);
			expect(drawn.firstEvolutionLevel).toBeLessThanOrEqual(25);
			expect(drawn.secondEvolutionLevel).toBeGreaterThanOrEqual(26);
			expect(drawn.secondEvolutionLevel).toBeLessThanOrEqual(50);
		}
	});

	it('knows the stage of each species', () => {
		expect(evolutionStage(1, links)).toBe(0);
		expect(evolutionStage(2, links)).toBe(1);
		expect(evolutionStage(3, links)).toBe(2);
		expect(evolutionStage(135, links)).toBe(1);
	});

	it('only reaches the first form in the first window', () => {
		expect(resolveEvolutions(1, 17, levels, links, first)).toEqual([]);
		expect(resolveEvolutions(1, 18, levels, links, first)).toEqual([2]);
		expect(resolveEvolutions(1, 33, levels, links, first)).toEqual([2]);
	});

	it('reaches the second form in the second window', () => {
		expect(resolveEvolutions(2, 33, levels, links, first)).toEqual([]);
		expect(resolveEvolutions(2, 34, levels, links, first)).toEqual([3]);
		// A big level jump (or a high-level capture) goes through both stages at once.
		expect(resolveEvolutions(1, 40, levels, links, first)).toEqual([2, 3]);
		expect(resolveEvolutions(3, 100, levels, links, first)).toEqual([]);
	});

	it('uses only the first level for single-stage families and picks one branch', () => {
		expect(resolveEvolutions(25, 50, levels, links, first)).toEqual([26]);
		expect(resolveEvolutions(133, 20, levels, links, () => 2)).toEqual([136]);
		expect(resolveEvolutions(10, 50, levels, links, first)).toEqual([]);
	});
});
