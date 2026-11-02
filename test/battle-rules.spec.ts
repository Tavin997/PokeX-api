import {
	calculateDamage,
	NO_MOVE,
	resolveTurn,
} from '../src/modules/battles/domain/battle-rules';

function stats(speed: number) {
	return [
		{ name: 'hp', baseStat: 1 },
		{ name: 'attack', baseStat: 100 },
		{ name: 'defense', baseStat: 50 },
		{ name: 'special-attack', baseStat: 100 },
		{ name: 'special-defense', baseStat: 50 },
		{ name: 'speed', baseStat: speed },
	];
}

function move(power: number | null, type = 'normal') {
	return { id: 1, name: 'move', power, accuracy: 100, pp: 10, type, damageClass: 'physical' };
}

describe('shared battle rules', () => {
	it('lets the faster side knock out the slower one before it acts', () => {
		const resolution = resolveTurn(
			{ combatant: { stats: stats(10), types: ['normal'], level: 1 }, currentHp: 11, move: move(1000) },
			{ combatant: { stats: stats(200), types: ['normal'], level: 1 }, currentHp: 11, move: move(1000) },
		);

		expect(resolution.firstSide).toBe('B');
		expect(resolution.sideA).toEqual({ currentHp: 0, damageDealt: 0 });
		expect(resolution.sideB.currentHp).toBe(11);
		expect(resolution.sideB.damageDealt).toBeGreaterThanOrEqual(11);
	});

	it('applies the same-type bonus and never deals damage with status moves', () => {
		const attacker = { stats: stats(50), types: ['fire'], level: 1 };
		const defender = { stats: stats(50) };

		expect(calculateDamage(attacker, move(null), defender)).toBe(0);
		expect(calculateDamage(attacker, NO_MOVE, defender)).toBe(0);
		// 98 base damage, x1.5 for the same type, plus the -2..2 variation
		const damage = calculateDamage(attacker, move(1000, 'fire'), defender);
		expect(damage).toBeGreaterThanOrEqual(145);
		expect(damage).toBeLessThanOrEqual(149);
	});
});
