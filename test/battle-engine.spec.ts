import {
	chooseAiMove,
	Combatant,
	createCombatant,
	lockedMoveId,
	resolveBattleTurn,
	Rng,
	STRUGGLE,
} from '../src/modules/battles/domain/battle-engine';
import { BattleMove } from '../src/modules/battles/domain/battle-rules';
import {
	calculateStats,
	pokemonStats,
	readBaseStats,
	StatTable,
} from '../src/modules/battles/domain/battle-stats';
import { typeEffectiveness, typeMatchup } from '../src/modules/battles/domain/type-chart';

// Every roll at its lowest: chances succeed, attacks hit, damage rolls 85%, ties go to side A.
const lowRolls: Rng = (min) => min;
// Every roll at its highest: side effects never trigger (except 100%) and damage rolls 100%.
const highRolls: Rng = (_min, max) => max - 1;
// Plays the given rolls in order, then falls back to the lowest roll.
function scriptedRolls(...rolls: number[]): Rng {
	return (min) => rolls.shift() ?? min;
}

const stats = (overrides: Partial<StatTable> = {}): StatTable => ({
	hp: 100,
	attack: 50,
	defense: 50,
	'special-attack': 50,
	'special-defense': 50,
	speed: 50,
	...overrides,
});

let nextMoveId = 1;
function move(name: string, overrides: Partial<BattleMove> = {}): BattleMove {
	nextMoveId += 1;
	return {
		id: nextMoveId,
		name,
		power: 40,
		accuracy: 100,
		pp: 10,
		type: 'normal',
		damageClass: 'physical',
		...overrides,
	};
}

function combatant(moves: BattleMove[], overrides: Partial<Combatant> = {}): Combatant {
	return createCombatant({
		name: 'pokemon',
		level: 50,
		types: ['normal'],
		stats: stats(),
		currentHp: 100,
		moves,
		pp: Object.fromEntries(moves.map(({ id, pp }) => [String(id), pp ?? 1])),
		...overrides,
	});
}

function eventTypes(events: Array<{ type: string }>): string[] {
	return events.map(({ type }) => type);
}

const tackle = move('tackle');
const splash = move('splash', { power: null, accuracy: null, damageClass: 'status' });

describe('type chart', () => {
	it('multiplies the effectiveness of both defending types', () => {
		expect(typeEffectiveness('water', ['fire'])).toBe(2);
		expect(typeEffectiveness('electric', ['water', 'flying'])).toBe(4);
		expect(typeEffectiveness('grass', ['fire', 'flying'])).toBe(0.25);
		expect(typeEffectiveness('electric', ['ground'])).toBe(0);
		expect(typeEffectiveness('normal', ['grass'])).toBe(1);
	});

	it('tells who has the type advantage', () => {
		expect(typeMatchup(['water'], ['fire'])).toBe('ADVANTAGE');
		expect(typeMatchup(['fire'], ['water'])).toBe('DISADVANTAGE');
		expect(typeMatchup(['normal'], ['normal'])).toBe('NEUTRAL');
		// Both hit each other super effectively.
		expect(typeMatchup(['dragon'], ['dragon'])).toBe('NEUTRAL');
	});
});

describe('battle stats', () => {
	const charmander = readBaseStats([
		{ name: 'hp', baseStat: 39 },
		{ name: 'attack', baseStat: 52 },
		{ name: 'defense', baseStat: 43 },
		{ name: 'special-attack', baseStat: 60 },
		{ name: 'special-defense', baseStat: 50 },
		{ name: 'speed', baseStat: 65 },
	]);

	it('sets every attribute from the level with the games formula', () => {
		expect(calculateStats(charmander, 50)).toEqual({
			hp: 39 + 50 + 10,
			attack: 52 + 5,
			defense: 43 + 5,
			'special-attack': 60 + 5,
			'special-defense': 50 + 5,
			speed: 65 + 5,
		});
		expect(calculateStats(charmander, 1).hp).toBe(11);
	});

	it('follows the species: an evolution at the same level has its own attributes', () => {
		const charmeleon = [
			{ name: 'hp', baseStat: 58 },
			{ name: 'attack', baseStat: 64 },
			{ name: 'defense', baseStat: 58 },
			{ name: 'special-attack', baseStat: 80 },
			{ name: 'special-defense', baseStat: 65 },
			{ name: 'speed', baseStat: 80 },
		];
		const evolved = pokemonStats(charmeleon, 20);
		const base = calculateStats(charmander, 20);
		expect(evolved.hp).toBe(Math.floor((2 * 58 * 20) / 100) + 20 + 10);
		expect(evolved.speed).toBeGreaterThan(base.speed);
		expect(evolved['special-attack']).toBeGreaterThan(base['special-attack']);
	});
});

describe('battle turns', () => {
	it('lets priority moves go first and the faster Pokémon act first otherwise', () => {
		const quickAttack = move('quick-attack');
		const slow = combatant([quickAttack], { stats: stats({ speed: 10 }) });
		const fast = combatant([tackle], { stats: stats({ speed: 200 }) });

		expect(resolveBattleTurn(
			{ combatant: slow, moveId: quickAttack.id },
			{ combatant: fast, moveId: tackle.id },
			{ rng: lowRolls },
		).firstSide).toBe('A');
		expect(resolveBattleTurn(
			{ combatant: combatant([tackle], { stats: stats({ speed: 10 }) }), moveId: tackle.id },
			{ combatant: fast, moveId: tackle.id },
			{ rng: lowRolls },
		).firstSide).toBe('B');
	});

	it('scales damage by type effectiveness and spends PP', () => {
		const waterGun = move('water-gun', { type: 'water', damageClass: 'special' });
		const attacker = combatant([waterGun], { types: ['water'] });
		const neutral = resolveBattleTurn(
			{ combatant: attacker, moveId: waterGun.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: highRolls },
		);
		const superEffective = resolveBattleTurn(
			{ combatant: attacker, moveId: waterGun.id },
			{ combatant: combatant([splash], { types: ['fire'] }), moveId: splash.id },
			{ rng: highRolls },
		);
		const neutralDamage = 100 - neutral.B.currentHp;
		// Same-type bonus and the roll are rounded once at the end, so doubling can be off by one.
		expect(Math.abs(100 - superEffective.B.currentHp - neutralDamage * 2)).toBeLessThanOrEqual(1);
		expect(superEffective.events).toContainEqual(expect.objectContaining({ type: 'DAMAGE', side: 'B', effectiveness: 2 }));
		expect(neutral.A.pp[String(waterGun.id)]).toBe(9);
	});

	it('does nothing to an immune type', () => {
		const shadowBall = move('lick', { type: 'ghost' });
		const result = resolveBattleTurn(
			{ combatant: combatant([shadowBall], { types: ['ghost'] }), moveId: shadowBall.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(result.B.currentHp).toBe(100);
		expect(eventTypes(result.events)).toContain('NO_EFFECT');
	});

	it('paralyzes with status moves, except Ground types against Thunder Wave', () => {
		const thunderWave = move('thunder-wave', { type: 'electric', power: null, accuracy: 90, damageClass: 'status' });
		const paralyzed = resolveBattleTurn(
			{ combatant: combatant([thunderWave]), moveId: thunderWave.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(paralyzed.B.status).toBe('PARALYSIS');

		const immune = resolveBattleTurn(
			{ combatant: combatant([thunderWave]), moveId: thunderWave.id },
			{ combatant: combatant([splash], { types: ['ground'] }), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(immune.B.status).toBeNull();
		expect(eventTypes(immune.events)).toContain('NO_EFFECT');
	});

	it('keeps a sleeping Pokémon from moving until it wakes up', () => {
		const sleeper = combatant([tackle], { status: 'SLEEP', sleepTurns: 2 });
		const first = resolveBattleTurn(
			{ combatant: sleeper, moveId: tackle.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(first.events).toContainEqual({ type: 'CANT_MOVE', side: 'A', reason: 'SLEEP' });
		expect(first.B.currentHp).toBe(100);

		const second = resolveBattleTurn(
			{ combatant: first.A, moveId: tackle.id },
			{ combatant: first.B, moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(second.A.status).toBeNull();
		expect(eventTypes(second.events)).toContain('STATUS_CURED');
		expect(second.B.currentHp).toBeLessThan(100);
	});

	it('hurts burned and badly poisoned Pokémon at the end of every turn', () => {
		const burned = resolveBattleTurn(
			{ combatant: combatant([splash], { status: 'BURN' }), moveId: splash.id },
			{ combatant: combatant([splash], { status: 'TOXIC' }), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(burned.A.currentHp).toBe(100 - 6);
		expect(burned.B.currentHp).toBe(100 - 6);

		const later = resolveBattleTurn(
			{ combatant: burned.A, moveId: splash.id },
			{ combatant: burned.B, moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(later.B.currentHp).toBe(100 - 6 - 12);
	});

	it('raises stat stages and uses them in the damage', () => {
		const swordsDance = move('swords-dance', { power: null, accuracy: null, damageClass: 'status' });
		const user = combatant([swordsDance, tackle]);
		const boosted = resolveBattleTurn(
			{ combatant: user, moveId: swordsDance.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: highRolls },
		);
		expect(boosted.A.volatile.stages).toEqual({ attack: 2 });
		expect(boosted.events).toContainEqual({ type: 'STAT_CHANGE', side: 'A', stat: 'attack', change: 2, stage: 2 });

		const plain = resolveBattleTurn(
			{ combatant: user, moveId: tackle.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: highRolls },
		);
		const strong = resolveBattleTurn(
			{ combatant: boosted.A, moveId: tackle.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: highRolls },
		);
		expect(100 - strong.B.currentHp).toBeGreaterThan((100 - plain.B.currentHp) * 1.8);
	});

	it('drains the seeded Pokémon into the seeder every turn', () => {
		const leechSeed = move('leech-seed', { type: 'grass', power: null, accuracy: 90, damageClass: 'status' });
		const result = resolveBattleTurn(
			{ combatant: combatant([leechSeed], { currentHp: 50 }), moveId: leechSeed.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(result.B.volatile.leechSeed).toBe(true);
		expect(result.B.currentHp).toBe(88);
		expect(result.A.currentHp).toBe(62);
	});

	it('halves physical damage behind Reflect', () => {
		const reflect = move('reflect', { type: 'psychic', power: null, accuracy: null, damageClass: 'status' });
		const plain = resolveBattleTurn(
			{ combatant: combatant([splash]), moveId: splash.id },
			{ combatant: combatant([tackle]), moveId: tackle.id },
			{ rng: highRolls },
		);
		const shielded = resolveBattleTurn(
			{ combatant: combatant([reflect], { stats: stats({ speed: 200 }) }), moveId: reflect.id },
			{ combatant: combatant([tackle]), moveId: tackle.id },
			{ rng: highRolls },
		);
		expect(100 - shielded.A.currentHp).toBe(Math.floor((100 - plain.A.currentHp) / 2));
		expect(shielded.A.side.reflectTurns).toBe(4);
	});

	it('deals fixed damage, hits several times and knocks out in one hit when the level allows', () => {
		const seismicToss = move('seismic-toss', { type: 'fighting', power: null });
		expect(resolveBattleTurn(
			{ combatant: combatant([seismicToss]), moveId: seismicToss.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		).B.currentHp).toBe(50);

		const doubleKick = move('double-kick', { type: 'fighting', power: 30 });
		const kicked = resolveBattleTurn(
			{ combatant: combatant([doubleKick]), moveId: doubleKick.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(kicked.events).toContainEqual(expect.objectContaining({ type: 'DAMAGE', side: 'B', hits: 2 }));

		const guillotine = move('guillotine', { power: null, accuracy: 30 });
		const ohko = resolveBattleTurn(
			{ combatant: combatant([guillotine]), moveId: guillotine.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(ohko.B.currentHp).toBe(0);
		const higherLevel = resolveBattleTurn(
			{ combatant: combatant([guillotine]), moveId: guillotine.id },
			{ combatant: combatant([splash], { level: 60 }), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(higherLevel.B.currentHp).toBe(100);
	});

	it('charges two-turn moves, dodging attacks while flying', () => {
		const fly = move('fly', { type: 'flying', power: 90, accuracy: 95 });
		const charging = resolveBattleTurn(
			{ combatant: combatant([fly], { stats: stats({ speed: 200 }) }), moveId: fly.id },
			{ combatant: combatant([tackle]), moveId: tackle.id },
			{ rng: lowRolls },
		);
		expect(charging.A.currentHp).toBe(100);
		expect(eventTypes(charging.events)).toEqual(['MOVE', 'CHARGING', 'MOVE', 'MISS']);
		expect(lockedMoveId(charging.A)).toBe(fly.id);

		const strike = resolveBattleTurn(
			{ combatant: charging.A, moveId: 999 },
			{ combatant: charging.B, moveId: tackle.id },
			{ rng: lowRolls },
		);
		expect(strike.B.currentHp).toBeLessThan(100);
		expect(strike.A.pp[String(fly.id)]).toBe(9);
		expect(lockedMoveId(strike.A)).toBeNull();
	});

	it('makes Hyper Beam skip the next turn unless it knocked the target out', () => {
		const hyperBeam = move('hyper-beam', { power: 150, accuracy: 90, damageClass: 'special' });
		const fired = resolveBattleTurn(
			{ combatant: combatant([hyperBeam]), moveId: hyperBeam.id },
			{ combatant: combatant([splash], { stats: stats({ hp: 500 }), currentHp: 500 }), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(fired.A.volatile.recharge).toBe(true);
		const resting = resolveBattleTurn(
			{ combatant: fired.A, moveId: hyperBeam.id },
			{ combatant: fired.B, moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(resting.events).toContainEqual({ type: 'CANT_MOVE', side: 'A', reason: 'RECHARGE' });
		expect(resting.A.pp[String(hyperBeam.id)]).toBe(9);
	});

	it('confuses the user after a rampage and makes confused Pokémon hit themselves', () => {
		const outrage = move('outrage', { type: 'dragon', power: 120 });
		let user = combatant([outrage], { stats: stats({ hp: 500 }), currentHp: 500 });
		let target = combatant([splash], { stats: stats({ hp: 2000 }), currentHp: 2000 });
		for (let turn = 0; turn < 2; turn += 1) {
			const result = resolveBattleTurn(
				{ combatant: user, moveId: outrage.id },
				{ combatant: target, moveId: splash.id },
				{ rng: lowRolls },
			);
			user = result.A;
			target = result.B;
		}
		expect(user.volatile.rampage).toBeUndefined();
		expect(user.volatile.confusionTurns).toBeGreaterThan(0);

		const confused = resolveBattleTurn(
			{ combatant: combatant([tackle], { volatile: { confusionTurns: 3 } }), moveId: tackle.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(confused.events).toContainEqual({ type: 'CANT_MOVE', side: 'A', reason: 'CONFUSION' });
		expect(confused.A.currentHp).toBeLessThan(100);
	});

	it('heals with Recover and fully with Rest, which puts the user to sleep', () => {
		const recover = move('recover', { power: null, accuracy: null, damageClass: 'status' });
		const rest = move('rest', { type: 'psychic', power: null, accuracy: null, damageClass: 'status' });
		expect(resolveBattleTurn(
			{ combatant: combatant([recover], { currentHp: 30 }), moveId: recover.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		).A.currentHp).toBe(80);

		const rested = resolveBattleTurn(
			{ combatant: combatant([rest], { currentHp: 10, status: 'POISON' }), moveId: rest.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(rested.A).toMatchObject({ currentHp: 100, status: 'SLEEP' });
	});

	it('calls a random move with Metronome and copies the target with Transform', () => {
		const metronome = move('metronome', { power: null, accuracy: null, damageClass: 'status' });
		const called = resolveBattleTurn(
			{ combatant: combatant([metronome]), moveId: metronome.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls, moveCatalog: [tackle] },
		);
		expect(called.events).toContainEqual(expect.objectContaining({ type: 'METRONOME', side: 'A', moveId: tackle.id }));
		expect(called.B.currentHp).toBeLessThan(100);

		const transform = move('transform', { power: null, accuracy: null, damageClass: 'status' });
		const copied = resolveBattleTurn(
			{ combatant: combatant([transform]), moveId: transform.id },
			{ combatant: combatant([tackle], { types: ['water'], stats: stats({ attack: 120 }) }), moveId: tackle.id },
			{ rng: lowRolls },
		);
		expect(copied.A.volatile.transform).toMatchObject({ types: ['water'], moves: [tackle] });
		expect(copied.A.volatile.transform?.stats.attack).toBe(120);
	});

	it('struggles when no move has PP left, hurting the user', () => {
		const exhausted = combatant([tackle], { pp: { [String(tackle.id)]: 0 } });
		const result = resolveBattleTurn(
			{ combatant: exhausted, moveId: STRUGGLE.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(result.events).toContainEqual(expect.objectContaining({ type: 'MOVE', side: 'A', moveName: 'struggle' }));
		expect(result.events).toContainEqual(expect.objectContaining({ type: 'DAMAGE', side: 'A', source: 'RECOIL', amount: 25 }));
	});

	it('makes the Explosion user faint first', () => {
		const explosion = move('explosion', { power: 250 });
		const result = resolveBattleTurn(
			{ combatant: combatant([explosion]), moveId: explosion.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(result.faintOrder).toEqual(['A', 'B']);
	});

	it('applies side effects only when their chance rolls', () => {
		const ember = move('ember', { type: 'fire', damageClass: 'special' });
		expect(resolveBattleTurn(
			{ combatant: combatant([ember]), moveId: ember.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		).B.status).toBe('BURN');
		expect(resolveBattleTurn(
			{ combatant: combatant([ember]), moveId: ember.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: highRolls },
		).B.status).toBeNull();
		// Fire types cannot be burned.
		expect(resolveBattleTurn(
			{ combatant: combatant([ember]), moveId: ember.id },
			{ combatant: combatant([splash], { types: ['fire'] }), moveId: splash.id },
			{ rng: lowRolls },
		).B.status).toBeNull();
	});

	it('lets a paralysis roll stop the move', () => {
		const result = resolveBattleTurn(
			{ combatant: combatant([tackle], { status: 'PARALYSIS' }), moveId: tackle.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: scriptedRolls(0, 0) },
		);
		expect(result.events).toContainEqual({ type: 'CANT_MOVE', side: 'A', reason: 'PARALYSIS' });
	});
});

describe('campaign shop perks in battle', () => {
	it('heals 1/16 of the maximum HP with Leftovers at the end of the turn', () => {
		const result = resolveBattleTurn(
			{ combatant: combatant([splash], { currentHp: 50, side: { leftovers: true } }), moveId: splash.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(result.A.currentHp).toBe(56);
		expect(result.events).toContainEqual({ type: 'HEAL', side: 'A', amount: 6, currentHp: 56, source: 'LEFTOVERS' });
	});

	it('lets the Focus Band hold on once per battle at 1 HP', () => {
		const strike = move('mega-strike', { power: 250 });
		const holder = combatant([splash], { currentHp: 30, side: { focusBand: true } });
		const first = resolveBattleTurn(
			{ combatant: holder, moveId: splash.id },
			{ combatant: combatant([strike], { stats: stats({ speed: 200 }) }), moveId: strike.id },
			{ rng: lowRolls },
		);
		expect(first.A.currentHp).toBe(1);
		expect(first.A.side.focusBand).toBe(false);
		expect(eventTypes(first.events)).toContain('FOCUS_BAND');
		expect(first.faintOrder).toEqual([]);

		const second = resolveBattleTurn(
			{ combatant: first.A, moveId: splash.id },
			{ combatant: combatant([strike], { stats: stats({ speed: 200 }) }), moveId: strike.id },
			{ rng: lowRolls },
		);
		expect(second.A.currentHp).toBe(0);
		expect(eventTypes(second.events)).not.toContain('FOCUS_BAND');
	});
});

describe('wild Pokémon choices', () => {
	it('prefers the most effective attack', () => {
		const waterGun = move('water-gun', { type: 'water', damageClass: 'special' });
		const user = combatant([tackle, waterGun], { types: ['water'] });
		expect(chooseAiMove(user, combatant([splash], { types: ['fire'] }), lowRolls)).toBe(waterGun.id);
	});

	it('only explodes when its HP is low', () => {
		const explosion = move('explosion', { power: 250 });
		const rockThrow = move('rock-throw', { type: 'rock', power: 50 });
		expect(chooseAiMove(combatant([explosion, rockThrow]), combatant([splash]), lowRolls)).toBe(rockThrow.id);
		expect(chooseAiMove(combatant([explosion, rockThrow], { currentHp: 20 }), combatant([splash]), lowRolls))
			.toBe(explosion.id);
	});

	it('struggles without PP and keeps a locked move', () => {
		expect(chooseAiMove(combatant([tackle], { pp: {} }), combatant([splash]), lowRolls)).toBe(STRUGGLE.id);
		expect(chooseAiMove(
			combatant([tackle], { volatile: { chargingMoveId: tackle.id } }),
			combatant([splash]),
			lowRolls,
		)).toBe(tackle.id);
	});
});
