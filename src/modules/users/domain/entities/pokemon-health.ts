export function calculateMaxHp(stats: unknown, level: number): number {
	if (!Array.isArray(stats)) {
		throw new Error('Os atributos de HP do Pokémon são inválidos');
	}

	const hpStat = stats.find(
		(stat): stat is { name: string; baseStat: number } =>
			typeof stat === 'object' &&
			stat !== null &&
			'name' in stat &&
			stat.name === 'hp' &&
			'baseStat' in stat &&
			typeof stat.baseStat === 'number',
	);
	if (!hpStat) {
		throw new Error('O Pokémon não possui um atributo de HP válido');
	}

	return Math.floor((2 * hpStat.baseStat * level) / 100) + level + 10;
}

export function isAbleToBattle(pokemon: { currentHp: number | null }): boolean {
	return pokemon.currentHp === null || pokemon.currentHp > 0;
}
