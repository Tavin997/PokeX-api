import {
	Combatant,
	createCombatant,
	resolveBattleTurn,
	Rng,
} from '../src/modules/battles/domain/battle-engine';
import { BattleMove } from '../src/modules/battles/domain/battle-rules';
import { StatTable } from '../src/modules/battles/domain/battle-stats';
import { getMoveEffect } from '../src/modules/battles/domain/move-effects';
import { applyBattleItem, applyMedicine } from '../src/modules/items/domain/entities/item-effect';
import { resolveEvolutions, stoneEvolution } from '../src/modules/pokemon/domain/entities/pokemon-evolution';
import {
	defaultMoveSet,
	isValidMoveChoice,
	learnMoves,
	movesLearnedBetween,
} from '../src/modules/pokemon/domain/entities/pokemon-moves';

// Every roll at its lowest: chances succeed, attacks hit, damage rolls 85%, ties go to side A.
const lowRolls: Rng = (min) => min;
// Every roll at its highest: side effects never trigger (except 100%) and damage rolls 100%.
const highRolls: Rng = (_min, max) => max - 1;

const stats = (overrides: Partial<StatTable> = {}): StatTable => ({
	hp: 100,
	attack: 50,
	defense: 50,
	'special-attack': 50,
	'special-defense': 50,
	speed: 50,
	...overrides,
});

let nextMoveId = 1000;
function move(name: string, overrides: Partial<BattleMove> = {}): BattleMove {
	nextMoveId += 1;
	return { id: nextMoveId, name, power: 40, accuracy: 100, pp: 10, type: 'normal', damageClass: 'physical', ...overrides };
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

describe('learned moves', () => {
	const bulbasaur = [
		{ level: 1, moveId: 33 },
		{ level: 4, moveId: 45 },
		{ level: 7, moveId: 73 },
		{ level: 10, moveId: 22 },
		{ level: 15, moveId: 77 },
		{ level: 15, moveId: 79 },
	];

	it('knows every level-up move up to its level and uses the last four learned', () => {
		expect(defaultMoveSet(bulbasaur, 1)).toEqual({ knownMoveIds: [33], moveIds: [33] });
		expect(defaultMoveSet(bulbasaur, 15)).toEqual({
			knownMoveIds: [33, 45, 73, 22, 77, 79],
			moveIds: [73, 22, 77, 79],
		});
	});

	it('learns the moves of the levels crossed, filling free slots only', () => {
		expect(movesLearnedBetween(bulbasaur, 6, 15)).toEqual([73, 22, 77, 79]);
		expect(learnMoves({ moveIds: [33, 45], knownMoveIds: [33, 45] }, [73, 22, 77])).toEqual({
			moveIds: [33, 45, 73, 22],
			knownMoveIds: [33, 45, 73, 22, 77],
			learned: [
				{ moveId: 73, equipped: true },
				{ moveId: 22, equipped: true },
				{ moveId: 77, equipped: false },
			],
		});
		// A move already known is not learned again.
		expect(learnMoves({ moveIds: [33], knownMoveIds: [33] }, [33]).learned).toEqual([]);
	});

	it('lets the trainer choose one to four distinct learned moves', () => {
		expect(isValidMoveChoice([33, 45, 73], [45])).toBe(true);
		expect(isValidMoveChoice([33, 45, 73], [])).toBe(false);
		expect(isValidMoveChoice([33, 45, 73], [33, 33])).toBe(false);
		expect(isValidMoveChoice([33, 45, 73], [33, 99])).toBe(false);
		expect(isValidMoveChoice([1, 2, 3, 4, 5], [1, 2, 3, 4, 5])).toBe(false);
	});
});

describe('evolution by stone', () => {
	const links = [
		{ fromPokemonId: 1, toPokemonId: 2 },
		{ fromPokemonId: 25, toPokemonId: 26, itemId: 83 },
		{ fromPokemonId: 133, toPokemonId: 134, itemId: 84 },
		{ fromPokemonId: 133, toPokemonId: 135, itemId: 83 },
		{ fromPokemonId: 133, toPokemonId: 136, itemId: 82 },
	];
	const levels = { firstEvolutionLevel: 15, secondEvolutionLevel: 26 };

	it('never evolves the stone species by level', () => {
		expect(resolveEvolutions(25, 100, levels, links)).toEqual([]);
		expect(resolveEvolutions(133, 100, levels, links)).toEqual([]);
		expect(resolveEvolutions(1, 15, levels, links)).toEqual([2]);
	});

	it('picks the evolution of the stone used (one per stone for Eevee)', () => {
		expect(stoneEvolution(25, 83, links)).toBe(26);
		expect(stoneEvolution(133, 83, links)).toBe(135);
		expect(stoneEvolution(133, 82, links)).toBe(136);
		expect(stoneEvolution(25, 82, links)).toBeNull();
		expect(stoneEvolution(1, 83, links)).toBeNull();
	});
});

describe('FireRed moves in the engine', () => {
	it('reads the effect derived from the PokéAPI, with the hand-written table winning', () => {
		const growl = move('growl', { effect: { stats: { target: 'target', changes: { attack: -1 }, chance: 100 } } });
		expect(getMoveEffect(growl)).toEqual({ stats: { target: 'target', changes: { attack: -1 }, chance: 100 } });
		expect(getMoveEffect(move('protect', { effect: { nothing: true } }))).toEqual({ priority: 4, protect: true });
	});

	it('blocks the hit with Protect and fails a second Protect in a row', () => {
		const protect = move('protect', { damageClass: 'status', power: null });
		const tackle = move('tackle');
		const first = resolveBattleTurn(
			{ combatant: combatant([protect]), moveId: protect.id },
			{ combatant: combatant([tackle]), moveId: tackle.id },
			{ rng: lowRolls },
		);
		expect(first.events).toContainEqual({ type: 'PROTECTED', side: 'A' });
		expect(first.A.currentHp).toBe(100);

		const second = resolveBattleTurn(
			{ combatant: first.A, moveId: protect.id },
			{ combatant: first.B, moveId: tackle.id },
			{ rng: lowRolls },
		);
		expect(second.events).toContainEqual({ type: 'FAILED', side: 'A' });
		expect(second.A.currentHp).toBeLessThan(100);
	});

	it('starts a sandstorm on both sides that hurts the Pokémon that do not resist it', () => {
		const sandstorm = move('sandstorm', { damageClass: 'status', power: null, type: 'rock' });
		const splash = move('splash', { damageClass: 'status', power: null });
		const result = resolveBattleTurn(
			{ combatant: combatant([sandstorm], { types: ['rock'] }), moveId: sandstorm.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(result.events).toContainEqual({ type: 'WEATHER', weather: 'SANDSTORM', ended: false });
		expect(result.A.currentHp).toBe(100);
		expect(result.B.currentHp).toBe(100 - Math.floor(100 / 16));
		expect(result.A.side.weather).toEqual({ kind: 'SANDSTORM', turns: 4 });
		expect(result.B.side.weather).toEqual({ kind: 'SANDSTORM', turns: 4 });
	});

	it('returns twice the physical damage taken with Counter', () => {
		const counter = move('counter', { power: null, type: 'fighting' });
		const tackle = move('tackle');
		const result = resolveBattleTurn(
			{ combatant: combatant([counter]), moveId: counter.id },
			{ combatant: combatant([tackle]), moveId: tackle.id },
			{ rng: lowRolls },
		);
		const taken = 100 - result.A.currentHp;
		expect(taken).toBeGreaterThan(0);
		expect(result.B.currentHp).toBe(100 - taken * 2);
	});

	it('lets the trainer use an item before the opponent moves', () => {
		const tackle = move('tackle');
		const result = resolveBattleTurn(
			{ combatant: combatant([tackle], { currentHp: 50 }), moveId: null, skip: true },
			{ combatant: combatant([tackle], { stats: stats({ speed: 200 }) }), moveId: tackle.id },
			{ rng: lowRolls },
		);
		expect(result.firstSide).toBe('A');
		expect(result.events.filter(({ type }) => type === 'MOVE')).toHaveLength(1);
		expect(result.B.currentHp).toBe(100);
	});
});

describe('held items', () => {
	it('heals 1/16 at the end of the turn with Leftovers', () => {
		const splash = move('splash', { damageClass: 'status', power: null });
		const result = resolveBattleTurn(
			{ combatant: combatant([splash], { currentHp: 50, heldItem: { held: 'LEFTOVERS' } }), moveId: splash.id },
			{ combatant: combatant([splash]), moveId: splash.id },
			{ rng: lowRolls },
		);
		expect(result.A.currentHp).toBe(56);
		expect(result.events).toContainEqual(expect.objectContaining({ type: 'HEAL', side: 'A', source: 'LEFTOVERS' }));
	});

	it('boosts the moves of its type and the Choice Band locks the first move', () => {
		const ember = move('ember', { type: 'fire', damageClass: 'special' });
		const tackle = move('tackle');
		const plain = resolveBattleTurn(
			{ combatant: combatant([ember]), moveId: ember.id },
			{ combatant: combatant([tackle], { stats: stats({ hp: 500 }), currentHp: 500 }), moveId: tackle.id },
			{ rng: highRolls },
		);
		const boosted = resolveBattleTurn(
			{ combatant: combatant([ember], { heldItem: { held: 'TYPE_BOOST', type: 'fire' } }), moveId: ember.id },
			{ combatant: combatant([tackle], { stats: stats({ hp: 500 }), currentHp: 500 }), moveId: tackle.id },
			{ rng: highRolls },
		);
		expect(500 - boosted.B.currentHp).toBeGreaterThan(500 - plain.B.currentHp);

		const growl = move('growl', { damageClass: 'status', power: null });
		const banded = resolveBattleTurn(
			{ combatant: combatant([tackle, growl], { heldItem: { held: 'CHOICE_BAND' } }), moveId: tackle.id },
			{ combatant: combatant([tackle], { stats: stats({ hp: 500 }), currentHp: 500 }), moveId: tackle.id },
			{ rng: highRolls },
		);
		expect(banded.A.volatile.choiceMoveId).toBe(tackle.id);
		const next = resolveBattleTurn(
			{ combatant: banded.A, moveId: growl.id },
			{ combatant: banded.B, moveId: tackle.id },
			{ rng: highRolls },
		);
		expect(next.events).toContainEqual(expect.objectContaining({ type: 'MOVE', side: 'A', moveId: tackle.id }));
	});
});

describe('item effects', () => {
	it('heals, revives and cures status only when it does something', () => {
		const care = { currentHp: 10, maxHp: 50, status: 'POISON' as const };
		expect(applyMedicine(care, { kind: 'HEAL_HP', amount: 20 })).toEqual({ ...care, currentHp: 30 });
		expect(applyMedicine(care, { kind: 'CURE_STATUS', cures: ['POISON', 'TOXIC'] })).toEqual({ ...care, status: null });
		expect(applyMedicine(care, { kind: 'CURE_STATUS', cures: ['BURN'] })).toBeNull();
		expect(applyMedicine(care, { kind: 'REVIVE', fraction: 0.5 })).toBeNull();
		expect(applyMedicine({ ...care, currentHp: 0 }, { kind: 'REVIVE', fraction: 0.5 }))
			.toEqual({ currentHp: 25, maxHp: 50, status: null });
		expect(applyMedicine({ ...care, currentHp: 0 }, { kind: 'HEAL_HP', amount: 'FULL' })).toBeNull();
		expect(applyMedicine({ ...care, currentHp: 50, status: null }, { kind: 'HEAL_HP', amount: 20 })).toBeNull();
	});

	it('restores PP and raises stats in battle', () => {
		const tackle = move('tackle', { pp: 35 });
		const pokemon = combatant([tackle], { pp: { [String(tackle.id)]: 5 } });
		const ether = applyBattleItem(pokemon, 'A', { kind: 'RESTORE_PP', amount: 10, allMoves: false }, tackle.id);
		expect(ether?.combatant.pp[String(tackle.id)]).toBe(15);
		expect(ether?.events).toEqual([{ type: 'PP_RESTORED', side: 'A', moveId: tackle.id, amount: 10 }]);

		const xAttack = applyBattleItem(pokemon, 'A', { kind: 'STAT_BOOST', stat: 'attack', stages: 1 });
		expect(xAttack?.combatant.volatile.stages).toEqual({ attack: 1 });
		expect(applyBattleItem(combatant([tackle], { volatile: { stages: { attack: 6 } } }), 'A', { kind: 'STAT_BOOST', stat: 'attack', stages: 1 }))
			.toBeNull();
		// The original combatant is not changed.
		expect(pokemon.pp[String(tackle.id)]).toBe(5);
	});
});
