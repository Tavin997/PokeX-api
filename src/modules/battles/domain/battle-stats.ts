export const STAT_NAMES = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'] as const;

export type StatName = (typeof STAT_NAMES)[number];
export type StatTable = Record<StatName, number>;

export function isStatName(value: unknown): value is StatName {
	return typeof value === 'string' && (STAT_NAMES as readonly string[]).includes(value);
}

// Reads the species' base stats saved as [{ name, baseStat }]. The seed guarantees all six; a missing
// one counts as 0 instead of breaking a battle.
export function readBaseStats(stats: unknown): StatTable {
	if (!Array.isArray(stats)) {
		throw new Error('Os atributos base do Pokémon são inválidos');
	}
	const table = {} as StatTable;
	for (const name of STAT_NAMES) {
		const stat = stats.find((entry) =>
			typeof entry === 'object' && entry !== null && 'name' in entry && entry.name === name,
		);
		table[name] = stat && typeof stat.baseStat === 'number' ? stat.baseStat : 0;
	}
	return table;
}

// The games' formula without IVs, EVs or natures: floor(2 × base × level / 100) + 5
// (HP: + level + 10). Every Pokémon uses it, wild or trainer's: attributes follow the level.
export function calculateStats(base: StatTable, level: number): StatTable {
	const stats = {} as StatTable;
	for (const name of STAT_NAMES) {
		stats[name] = Math.floor((2 * base[name] * level) / 100) + 5;
	}
	stats.hp += 5 + level;
	return stats;
}

// Attributes of a species saved as [{ name, baseStat }] at a level.
export function pokemonStats(speciesStats: unknown, level: number): StatTable {
	return calculateStats(readBaseStats(speciesStats), level);
}
