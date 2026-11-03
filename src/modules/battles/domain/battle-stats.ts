export const STAT_NAMES = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'] as const;

export type StatName = (typeof STAT_NAMES)[number];
export type StatTable = Record<StatName, number>;
export type StatPoints = Partial<Record<StatName, number>>;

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

function sumStats(stats: StatTable): number {
	return STAT_NAMES.reduce((total, name) => total + stats[name], 0);
}

// The games' formula without IVs, EVs or natures: floor(2 × base × level / 100) + 5 (HP: + level + 10).
function formulaGrowth(base: number, level: number): number {
	return Math.floor((2 * base * level) / 100);
}

// Points a Pokémon earns from level 1 up to `level`: about 2% of its base stat total per level,
// the same total the games' formula spreads on its own.
export function statPointsForLevel(base: StatTable, level: number): number {
	return Math.floor((2 * sumStats(base) * (level - 1)) / 100);
}

// The games' own spread: what a Pokémon that never chose its points has.
export function autoStatPoints(base: StatTable, level: number): Required<StatPoints> {
	const points = {} as Required<StatPoints>;
	for (const name of STAT_NAMES) {
		points[name] = formulaGrowth(base[name], level) - formulaGrowth(base[name], 1);
	}
	return points;
}

export function spentStatPoints(points: StatPoints): number {
	return STAT_NAMES.reduce((total, name) => total + (points[name] ?? 0), 0);
}

// Saved points, or the games' spread at the current level for a Pokémon that has none saved yet
// (the starting state of every Pokémon until it levels up and earns points to choose).
export function readStatPoints(stored: unknown, base: StatTable, level: number): StatPoints {
	if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) {
		return autoStatPoints(base, level);
	}
	const points: StatPoints = {};
	for (const [name, value] of Object.entries(stored)) {
		if (isStatName(name) && Number.isInteger(value) && (value as number) > 0) {
			points[name] = value as number;
		}
	}
	return points;
}

export function availableStatPoints(base: StatTable, level: number, points: StatPoints): number {
	return Math.max(0, statPointsForLevel(base, level) - spentStatPoints(points));
}

// Level-1 value of the formula plus the chosen points; HP also grows by 1 per level, as in the games.
export function calculateBattleStats(base: StatTable, level: number, points: StatPoints): StatTable {
	const stats = {} as StatTable;
	for (const name of STAT_NAMES) {
		stats[name] = formulaGrowth(base[name], 1) + 5 + (points[name] ?? 0);
	}
	stats.hp += 5 + level;
	return stats;
}

// Wild Pokémon and bosses use the games' formula.
export function calculateWildStats(base: StatTable, level: number): StatTable {
	return calculateBattleStats(base, level, autoStatPoints(base, level));
}

// An evolved form keeps the trainer's points and gets the extra points its larger stat total would
// have earned, already spread in proportion to the evolution's base stats.
export function evolvedStatPoints(
	base: StatTable,
	form: StatTable,
	level: number,
	points: StatPoints,
): StatPoints {
	const extra = Math.max(0, statPointsForLevel(form, level) - statPointsForLevel(base, level));
	const total = sumStats(form);
	const evolved: StatPoints = { ...points };
	for (const name of STAT_NAMES) {
		evolved[name] = (evolved[name] ?? 0) + Math.floor((extra * form[name]) / total);
	}
	return evolved;
}

// Stats of a trainer's Pokémon in its current form (the campaign evolution, when there is one).
export function trainerPokemonStats(
	pokemon: { level: number; statPoints: unknown },
	baseSpeciesStats: unknown,
	formSpeciesStats?: unknown,
): StatTable {
	const base = readBaseStats(baseSpeciesStats);
	const points = readStatPoints(pokemon.statPoints, base, pokemon.level);
	if (formSpeciesStats === undefined || formSpeciesStats === null) {
		return calculateBattleStats(base, pokemon.level, points);
	}
	const form = readBaseStats(formSpeciesStats);
	return calculateBattleStats(form, pokemon.level, evolvedStatPoints(base, form, pokemon.level, points));
}
