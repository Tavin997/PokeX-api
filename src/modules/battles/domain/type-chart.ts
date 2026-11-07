// Modern type chart (the species and moves use today's typing, with Fairy, Steel and Dark).
// Only multipliers other than 1 are listed: attacking type -> defending type -> multiplier.
const TYPE_CHART: Record<string, Record<string, number>> = {
	normal: { rock: 0.5, ghost: 0, steel: 0.5 },
	fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
	water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
	electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
	grass: {
		fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5,
	},
	ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
	fighting: {
		normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5,
	},
	poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
	ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
	flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
	psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
	bug: {
		fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5,
	},
	rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
	ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
	dragon: { dragon: 2, steel: 0.5, fairy: 0 },
	dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
	steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
	fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
};

// The 18 types, as the species and moves store them (lowercase).
export const POKEMON_TYPES = Object.keys(TYPE_CHART);

export type Matchup = 'ADVANTAGE' | 'DISADVANTAGE' | 'NEUTRAL';

export function readTypes(types: unknown): string[] {
	return Array.isArray(types) ? types.filter((type): type is string => typeof type === 'string') : [];
}

// 0, 0.25, 0.5, 1, 2 or 4 against a Pokémon with one or two types.
export function typeEffectiveness(moveType: string, defenderTypes: string[]): number {
	return defenderTypes.reduce((multiplier, type) => multiplier * (TYPE_CHART[moveType]?.[type] ?? 1), 1);
}

// Compares the best hit each Pokémon's own types land on the other (the same-type moves they rely on).
export function typeMatchup(attackerTypes: string[], defenderTypes: string[]): Matchup {
	const best = (from: string[], against: string[]) =>
		Math.max(...from.map((type) => typeEffectiveness(type, against)), 0);
	const dealt = best(attackerTypes, defenderTypes);
	const taken = best(defenderTypes, attackerTypes);
	if (dealt > taken) {
		return 'ADVANTAGE';
	}
	return dealt < taken ? 'DISADVANTAGE' : 'NEUTRAL';
}
