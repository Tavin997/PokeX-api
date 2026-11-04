import { randomInt } from 'node:crypto';
import { BattleMove } from './battle-rules';
import { StatTable } from './battle-stats';
import { getMoveEffect, MajorStatus, MoveEffect, StageStat, STRUGGLE_MOVE_ID } from './move-effects';
import { typeEffectiveness } from './type-chart';

// Random integer in [min, maxExclusive); injectable so tests can fix the dice.
export type Rng = (min: number, maxExclusive: number) => number;
const defaultRng: Rng = (min, maxExclusive) => randomInt(min, maxExclusive);

export const STRUGGLE: BattleMove = {
	id: STRUGGLE_MOVE_ID,
	name: 'struggle',
	power: 50,
	accuracy: null,
	pp: null,
	type: 'typeless',
	damageClass: 'physical',
};

const MAX_STAGE = 6;
const CONFUSION_HIT: BattleMove = { ...STRUGGLE, id: 0, name: 'confusion-hit', power: 40 };

// Conditions that only last while the Pokémon stays in battle (they end when it is switched out).
export interface VolatileState {
	stages?: Partial<Record<StageStat, number>>;
	confusionTurns?: number;
	leechSeed?: boolean;
	trapTurns?: number;
	chargingMoveId?: number;
	invulnerable?: boolean;
	recharge?: boolean;
	rampage?: { moveId: number; turns: number };
	toxicCounter?: number;
	flinched?: boolean;
	transform?: { types: string[]; stats: StatTable; moves: BattleMove[]; pp: Record<string, number> };
}

// Reflect and Light Screen protect the side, whoever is in battle. Leftovers and Focus Band are
// campaign shop perks of the player's side.
export interface SideConditions {
	reflectTurns?: number;
	lightScreenTurns?: number;
	// Heals 1/16 of the maximum HP at the end of every turn.
	leftovers?: boolean;
	// Still unused this battle: the next move that would knock the Pokémon out leaves it at 1 HP.
	focusBand?: boolean;
}

export interface Combatant {
	name: string;
	level: number;
	types: string[];
	stats: StatTable;
	currentHp: number;
	moves: BattleMove[];
	pp: Record<string, number>;
	status: MajorStatus | null;
	sleepTurns: number;
	volatile: VolatileState;
	side: SideConditions;
}

export type SideKey = 'A' | 'B';
export type CantMoveReason = 'SLEEP' | 'FREEZE' | 'PARALYSIS' | 'FLINCH' | 'RECHARGE' | 'CONFUSION';
export type DamageSource = 'MOVE' | 'RECOIL' | 'CONFUSION' | 'POISON' | 'BURN' | 'LEECH_SEED' | 'TRAP' | 'CRASH';

// What happened during the turn, in order, so the client can narrate it. `side` is who it happened to.
export type BattleEvent =
	| { type: 'MOVE'; side: SideKey; moveId: number; moveName: string }
	| { type: 'METRONOME'; side: SideKey; moveId: number; moveName: string }
	| {
		type: 'DAMAGE';
		side: SideKey;
		amount: number;
		currentHp: number;
		source: DamageSource;
		effectiveness?: number;
		hits?: number;
	}
	| { type: 'HEAL'; side: SideKey; amount: number; currentHp: number; source?: 'LEFTOVERS' }
	| { type: 'MISS'; side: SideKey }
	| { type: 'NO_EFFECT'; side: SideKey }
	| { type: 'FAILED'; side: SideKey }
	| { type: 'CANT_MOVE'; side: SideKey; reason: CantMoveReason }
	| { type: 'STATUS'; side: SideKey; status: MajorStatus }
	| { type: 'STATUS_CURED'; side: SideKey; status: MajorStatus }
	| { type: 'CONFUSED'; side: SideKey }
	| { type: 'CONFUSION_ENDED'; side: SideKey }
	| { type: 'STAT_CHANGE'; side: SideKey; stat: StageStat; change: number; stage: number }
	| { type: 'CHARGING'; side: SideKey; moveId: number; moveName: string }
	| { type: 'LEECH_SEED'; side: SideKey }
	| { type: 'TRAPPED'; side: SideKey }
	| { type: 'SCREEN'; side: SideKey; screen: 'REFLECT' | 'LIGHT_SCREEN' }
	| { type: 'TRANSFORM'; side: SideKey; into: string }
	| { type: 'NOTHING_HAPPENED'; side: SideKey }
	| { type: 'FOCUS_BAND'; side: SideKey }
	| { type: 'FAINT'; side: SideKey };

// One executed attack, kept for the turn animation: who used what and how much damage it dealt.
export interface TurnAction {
	side: SideKey;
	moveId: number;
	moveName: string;
	damage: number;
}

export interface TurnResult {
	firstSide: SideKey;
	A: Combatant;
	B: Combatant;
	events: BattleEvent[];
	actions: TurnAction[];
	faintOrder: SideKey[];
}

export interface TurnOptions {
	rng?: Rng;
	// Moves Metronome can call.
	moveCatalog?: BattleMove[];
}

export function createCombatant(
	values: Omit<Combatant, 'status' | 'sleepTurns' | 'volatile' | 'side'> &
		Partial<Pick<Combatant, 'status' | 'sleepTurns' | 'volatile' | 'side'>>,
): Combatant {
	return { status: null, sleepTurns: 0, volatile: {}, side: {}, ...values };
}

export function activeMoves(combatant: Combatant): BattleMove[] {
	return combatant.volatile.transform?.moves ?? combatant.moves;
}

function activePp(combatant: Combatant): Record<string, number> {
	return combatant.volatile.transform?.pp ?? combatant.pp;
}

// Two-turn moves and rampages keep using the same move; Hyper Beam forces a recharge turn.
export function lockedMoveId(combatant: Combatant): number | null {
	return combatant.volatile.chargingMoveId ?? combatant.volatile.rampage?.moveId ?? null;
}

export function mustRecharge(combatant: Combatant): boolean {
	return combatant.volatile.recharge === true;
}

export function hasUsableMove(combatant: Combatant): boolean {
	const pp = activePp(combatant);
	return activeMoves(combatant).some((move) => (pp[String(move.id)] ?? 0) > 0);
}

// Whether the trainer may pick this move now (a locked turn accepts anything: the server picks).
export function canChooseMove(combatant: Combatant, moveId: number): boolean {
	if (lockedMoveId(combatant) !== null || mustRecharge(combatant)) {
		return true;
	}
	if (moveId === STRUGGLE_MOVE_ID) {
		return !hasUsableMove(combatant);
	}
	const move = activeMoves(combatant).find(({ id }) => id === moveId);
	return move !== undefined && (activePp(combatant)[String(moveId)] ?? 0) > 0;
}

function clone(combatant: Combatant): Combatant {
	return JSON.parse(JSON.stringify(combatant)) as Combatant;
}

function chance(rng: Rng, percent: number): boolean {
	return percent >= 100 || rng(0, 100) < percent;
}

function stageMultiplier(stage: number): number {
	return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
}

function accuracyMultiplier(stage: number): number {
	return stage >= 0 ? (3 + stage) / 3 : 3 / (3 - stage);
}

function stage(combatant: Combatant, stat: StageStat): number {
	return combatant.volatile.stages?.[stat] ?? 0;
}

function statValue(combatant: Combatant, stat: Exclude<StageStat, 'accuracy' | 'evasion'>): number {
	const stats = combatant.volatile.transform?.stats ?? combatant.stats;
	return Math.max(1, Math.floor(stats[stat] * stageMultiplier(stage(combatant, stat))));
}

function typesOf(combatant: Combatant): string[] {
	return combatant.volatile.transform?.types ?? combatant.types;
}

export function effectiveSpeed(combatant: Combatant): number {
	const speed = statValue(combatant, 'speed');
	return combatant.status === 'PARALYSIS' ? Math.floor(speed / 2) : speed;
}

class TurnContext {
	readonly events: BattleEvent[] = [];
	readonly actions: TurnAction[] = [];
	readonly faintOrder: SideKey[] = [];
	private readonly focusBandSides: SideKey[] = [];

	constructor(
		readonly sides: Record<SideKey, Combatant>,
		readonly rng: Rng,
		readonly moveCatalog: BattleMove[],
	) {}

	other(side: SideKey): SideKey {
		return side === 'A' ? 'B' : 'A';
	}

	damage(side: SideKey, amount: number, source: DamageSource, extra: Partial<Extract<BattleEvent, { type: 'DAMAGE' }>> = {}) {
		const combatant = this.sides[side];
		const dealt = Math.min(combatant.currentHp, Math.max(0, amount));
		combatant.currentHp -= dealt;
		this.events.push({ type: 'DAMAGE', side, amount: dealt, currentHp: combatant.currentHp, source, ...extra });
		this.checkFaint(side);
		return dealt;
	}

	heal(side: SideKey, amount: number, source?: 'LEFTOVERS') {
		const combatant = this.sides[side];
		const healed = Math.min(combatant.stats.hp - combatant.currentHp, Math.max(0, amount));
		if (healed > 0) {
			combatant.currentHp += healed;
			this.events.push({ type: 'HEAL', side, amount: healed, currentHp: combatant.currentHp, ...(source ? { source } : {}) });
		}
		return healed;
	}

	// Focus Band: a move that would knock out a Pokémon with more than 1 HP leaves it at 1, once per battle.
	holdOn(side: SideKey, amount: number): number {
		const target = this.sides[side];
		if (!target.side.focusBand || target.currentHp <= 1 || amount < target.currentHp) {
			return amount;
		}
		target.side.focusBand = false;
		this.focusBandSides.push(side);
		return target.currentHp - 1;
	}

	// The Focus Band events go right after the hit they softened.
	flushFocusBand() {
		for (const side of this.focusBandSides.splice(0)) {
			this.events.push({ type: 'FOCUS_BAND', side });
		}
	}

	checkFaint(side: SideKey) {
		if (this.sides[side].currentHp <= 0 && !this.faintOrder.includes(side)) {
			this.faintOrder.push(side);
			this.events.push({ type: 'FAINT', side });
		}
	}

	alive(side: SideKey): boolean {
		return this.sides[side].currentHp > 0;
	}
}

// Picks the move a side really uses this turn and spends its PP (locked moves cost nothing).
function selectMove(combatant: Combatant, requestedMoveId: number | null): { move: BattleMove; forced: boolean } {
	const locked = lockedMoveId(combatant);
	const moves = activeMoves(combatant);
	if (locked !== null) {
		return { move: moves.find(({ id }) => id === locked) ?? STRUGGLE, forced: true };
	}
	if (mustRecharge(combatant)) {
		return { move: STRUGGLE, forced: true };
	}
	const pp = activePp(combatant);
	const move = moves.find(({ id }) => id === requestedMoveId && (pp[String(id)] ?? 0) > 0);
	if (!move) {
		return { move: STRUGGLE, forced: false };
	}
	pp[String(move.id)] -= 1;
	return { move, forced: false };
}

function priorityOf(move: BattleMove): number {
	return getMoveEffect(move.name).priority ?? 0;
}

// Higher priority first, then the faster Pokémon; ties are random.
function firstSide(context: TurnContext, moves: Record<SideKey, BattleMove>): SideKey {
	const priorityA = priorityOf(moves.A);
	const priorityB = priorityOf(moves.B);
	if (priorityA !== priorityB) {
		return priorityA > priorityB ? 'A' : 'B';
	}
	const speedA = effectiveSpeed(context.sides.A);
	const speedB = effectiveSpeed(context.sides.B);
	if (speedA === speedB) {
		return context.rng(0, 2) === 0 ? 'A' : 'B';
	}
	return speedA > speedB ? 'A' : 'B';
}

export function resolveBattleTurn(
	sideA: { combatant: Combatant; moveId: number | null },
	sideB: { combatant: Combatant; moveId: number | null },
	options: TurnOptions = {},
): TurnResult {
	const context = new TurnContext(
		{ A: clone(sideA.combatant), B: clone(sideB.combatant) },
		options.rng ?? defaultRng,
		options.moveCatalog ?? [],
	);
	const selected = {
		A: selectMove(context.sides.A, sideA.moveId),
		B: selectMove(context.sides.B, sideB.moveId),
	};
	const first = firstSide(context, { A: selected.A.move, B: selected.B.move });
	const order: SideKey[] = [first, context.other(first)];

	for (const side of order) {
		if (context.alive(side) && context.alive(context.other(side))) {
			useMove(context, side, selected[side].move);
		}
	}
	for (const side of order) {
		endOfTurn(context, side);
	}
	for (const side of order) {
		const combatant = context.sides[side];
		combatant.volatile.flinched = false;
		combatant.side.reflectTurns = countDown(combatant.side.reflectTurns);
		combatant.side.lightScreenTurns = countDown(combatant.side.lightScreenTurns);
	}

	return {
		firstSide: first,
		A: context.sides.A,
		B: context.sides.B,
		events: context.events,
		actions: context.actions,
		faintOrder: context.faintOrder,
	};
}

function countDown(turns: number | undefined): number | undefined {
	return turns === undefined || turns <= 1 ? undefined : turns - 1;
}

// Sleep, freeze, flinch, confusion and paralysis can stop a Pokémon before it moves.
function canAct(context: TurnContext, side: SideKey): boolean {
	const user = context.sides[side];
	const stop = (reason: CantMoveReason) => {
		context.events.push({ type: 'CANT_MOVE', side, reason });
		user.volatile.chargingMoveId = undefined;
		user.volatile.invulnerable = undefined;
		user.volatile.rampage = undefined;
		return false;
	};

	if (user.volatile.recharge) {
		user.volatile.recharge = undefined;
		return stop('RECHARGE');
	}
	if (user.status === 'SLEEP') {
		user.sleepTurns = Math.max(0, user.sleepTurns - 1);
		if (user.sleepTurns > 0) {
			return stop('SLEEP');
		}
		user.status = null;
		context.events.push({ type: 'STATUS_CURED', side, status: 'SLEEP' });
	}
	if (user.status === 'FREEZE') {
		if (!chance(context.rng, 20)) {
			return stop('FREEZE');
		}
		user.status = null;
		context.events.push({ type: 'STATUS_CURED', side, status: 'FREEZE' });
	}
	if (user.volatile.flinched) {
		return stop('FLINCH');
	}
	if ((user.volatile.confusionTurns ?? 0) > 0) {
		user.volatile.confusionTurns = (user.volatile.confusionTurns ?? 1) - 1;
		if (user.volatile.confusionTurns === 0) {
			context.events.push({ type: 'CONFUSION_ENDED', side });
		} else {
			context.events.push({ type: 'CONFUSED', side });
			if (chance(context.rng, 33)) {
				context.damage(side, calculateDamage(context, user, user, CONFUSION_HIT, 1), 'CONFUSION');
				return stop('CONFUSION');
			}
		}
	}
	if (user.status === 'PARALYSIS' && chance(context.rng, 25)) {
		return stop('PARALYSIS');
	}
	return true;
}

function useMove(context: TurnContext, side: SideKey, move: BattleMove): void {
	if (!canAct(context, side)) {
		return;
	}
	context.events.push({ type: 'MOVE', side, moveId: move.id, moveName: move.name });
	executeMove(context, side, move);
}

// `called`: chosen by Metronome, so it hits at once (no charging turn or rampage to lock in).
function executeMove(context: TurnContext, side: SideKey, move: BattleMove, called = false): void {
	const targetSide = context.other(side);
	const user = context.sides[side];
	const target = context.sides[targetSide];
	const baseEffect = getMoveEffect(move.name);
	const effect: MoveEffect = called ? { ...baseEffect, charge: undefined, rampage: undefined } : baseEffect;

	if (effect.metronome) {
		const options = context.moveCatalog.filter(({ name }) => !['metronome', 'transform', 'struggle'].includes(name));
		if (options.length === 0) {
			context.events.push({ type: 'FAILED', side });
			return;
		}
		const called = options[context.rng(0, options.length)];
		context.events.push({ type: 'METRONOME', side, moveId: called.id, moveName: called.name });
		executeMove(context, side, called, true);
		return;
	}
	if (effect.nothing) {
		context.events.push({ type: 'NOTHING_HAPPENED', side });
		return;
	}
	if (effect.charge && user.volatile.chargingMoveId !== move.id) {
		user.volatile.chargingMoveId = move.id;
		user.volatile.invulnerable = effect.charge.invulnerable;
		context.events.push({ type: 'CHARGING', side, moveId: move.id, moveName: move.name });
		if (effect.charge.boost) {
			changeStages(context, side, effect.charge.boost);
		}
		return;
	}
	if (effect.charge) {
		user.volatile.chargingMoveId = undefined;
		user.volatile.invulnerable = undefined;
	}

	const isDamaging = (effect.power ?? move.power ?? 0) > 0 || effect.fixedDamage !== undefined || effect.ohko;
	const targetsOpponent = isDamaging || effect.ailment !== undefined || effect.confuse !== undefined ||
		effect.leechSeed || effect.transform || effect.stats?.target === 'target';

	if (targetsOpponent && !isDamaging && effect.transform) {
		transform(context, side);
		return;
	}
	if (targetsOpponent && target.volatile.invulnerable) {
		context.events.push({ type: 'MISS', side });
		return;
	}
	if (targetsOpponent && !effect.ohko && !hits(context, user, target, move)) {
		context.events.push({ type: 'MISS', side });
		if (effect.crashOnMiss) {
			context.damage(side, Math.floor(user.stats.hp / 2), 'CRASH');
		}
		user.volatile.rampage = undefined;
		return;
	}

	if (isDamaging) {
		damagingMove(context, side, move, effect);
		return;
	}
	statusMove(context, side, move, effect);
}

function hits(context: TurnContext, user: Combatant, target: Combatant, move: BattleMove): boolean {
	if (move.accuracy === null) {
		return true;
	}
	const accuracy = move.accuracy * accuracyMultiplier(
		Math.max(-MAX_STAGE, Math.min(MAX_STAGE, stage(user, 'accuracy') - stage(target, 'evasion'))),
	);
	return context.rng(0, 100) < accuracy;
}

function hitCount(context: TurnContext, effect: MoveEffect): number {
	if (!effect.hits) {
		return 1;
	}
	const [min, max] = effect.hits;
	if (min === max) {
		return min;
	}
	// 2-5 hits: 35% / 35% / 15% / 15%, as in the games.
	const roll = context.rng(0, 100);
	return roll < 35 ? 2 : roll < 70 ? 3 : roll < 85 ? 4 : 5;
}

export function calculateDamage(
	context: { rng: Rng },
	user: Combatant,
	target: Combatant,
	move: BattleMove,
	effectiveness: number,
	power = move.power ?? 0,
): number {
	if (power <= 0 || effectiveness === 0) {
		return 0;
	}
	const physical = move.damageClass === 'physical';
	const attack = statValue(user, physical ? 'attack' : 'special-attack');
	const defense = statValue(target, physical ? 'defense' : 'special-defense');
	let damage = Math.floor(Math.floor((Math.floor((2 * user.level) / 5 + 2) * power * attack) / defense) / 50) + 2;
	if (typesOf(user).includes(move.type)) {
		damage *= 1.5;
	}
	damage *= effectiveness;
	if (physical && user.status === 'BURN') {
		damage /= 2;
	}
	if ((physical && target.side.reflectTurns) || (!physical && target.side.lightScreenTurns)) {
		damage /= 2;
	}
	damage = Math.floor((damage * context.rng(85, 101)) / 100);
	return Math.max(1, damage);
}

function fixedDamage(context: TurnContext, user: Combatant, effect: MoveEffect): number {
	if (effect.fixedDamage === 'LEVEL') {
		return user.level;
	}
	if (effect.fixedDamage === 'PSYWAVE') {
		return Math.max(1, Math.floor((user.level * context.rng(50, 151)) / 100));
	}
	return effect.fixedDamage ?? 0;
}

function damagingMove(context: TurnContext, side: SideKey, move: BattleMove, effect: MoveEffect): void {
	const targetSide = context.other(side);
	const user = context.sides[side];
	const target = context.sides[targetSide];
	const effectiveness = move.type === 'typeless' ? 1 : typeEffectiveness(move.type, typesOf(target));

	// The user faints first, so it loses when both last Pokémon go down (as in the games).
	if (effect.selfDestruct) {
		context.damage(side, user.currentHp, 'RECOIL');
	}
	if (effectiveness === 0) {
		context.events.push({ type: 'NO_EFFECT', side: targetSide });
		user.volatile.rampage = undefined;
		return;
	}
	if (effect.requiresSleepingTarget && target.status !== 'SLEEP') {
		context.events.push({ type: 'FAILED', side });
		return;
	}

	let dealt = 0;
	if (effect.ohko) {
		if (target.level > user.level || context.rng(0, 100) >= 30 + user.level - target.level) {
			context.events.push({ type: target.level > user.level ? 'FAILED' : 'MISS', side });
			return;
		}
		dealt = context.damage(targetSide, context.holdOn(targetSide, target.currentHp), 'MOVE', { effectiveness: 1 });
		context.flushFocusBand();
	} else {
		const count = hitCount(context, effect);
		let landed = 0;
		for (let hit = 0; hit < count && context.alive(targetSide); hit += 1) {
			const amount = effect.fixedDamage !== undefined
				? fixedDamage(context, user, effect)
				: calculateDamage(context, user, target, move, effectiveness, effect.power ?? move.power ?? 0);
			const before = target.currentHp;
			target.currentHp = Math.max(0, target.currentHp - context.holdOn(targetSide, amount));
			dealt += before - target.currentHp;
			landed += 1;
		}
		context.events.push({
			type: 'DAMAGE',
			side: targetSide,
			amount: dealt,
			currentHp: target.currentHp,
			source: 'MOVE',
			effectiveness: effect.fixedDamage !== undefined ? 1 : effectiveness,
			...(landed > 1 ? { hits: landed } : {}),
		});
		context.flushFocusBand();
		context.checkFaint(targetSide);
	}
	context.actions.push({ side, moveId: move.id, moveName: move.name, damage: dealt });

	if (target.status === 'FREEZE' && move.type === 'fire' && context.alive(targetSide)) {
		target.status = null;
		context.events.push({ type: 'STATUS_CURED', side: targetSide, status: 'FREEZE' });
	}
	if (effect.drain && dealt > 0) {
		context.heal(side, Math.max(1, Math.floor(dealt * effect.drain)));
	}
	if (effect.recoil && dealt > 0) {
		context.damage(side, Math.max(1, Math.floor(dealt * effect.recoil)), 'RECOIL');
	}
	if (move.id === STRUGGLE.id) {
		context.damage(side, Math.max(1, Math.floor(user.stats.hp / 4)), 'RECOIL');
	}
	// As in the first games, Hyper Beam needs no recharge when it knocks the target out.
	if (effect.recharge && context.alive(targetSide)) {
		user.volatile.recharge = true;
	}
	if (effect.rampage) {
		continueRampage(context, side, move);
	}

	if (!context.alive(targetSide) || dealt === 0) {
		return;
	}
	if (effect.trap && !target.volatile.trapTurns) {
		target.volatile.trapTurns = context.rng(4, 6);
		context.events.push({ type: 'TRAPPED', side: targetSide });
	}
	if (effect.ailment && chance(context.rng, effect.ailment.chance)) {
		const status = effect.ailment.status === 'TRI_ATTACK'
			? (['BURN', 'FREEZE', 'PARALYSIS'] as const)[context.rng(0, 3)]
			: effect.ailment.status;
		inflictStatus(context, targetSide, status, move, false);
	}
	if (effect.confuse && chance(context.rng, effect.confuse)) {
		confuse(context, targetSide, false);
	}
	if (effect.flinch && chance(context.rng, effect.flinch)) {
		target.volatile.flinched = true;
	}
	if (effect.stats && chance(context.rng, effect.stats.chance)) {
		changeStages(context, effect.stats.target === 'self' ? side : targetSide, effect.stats.changes);
	}
}

// Petal Dance and Outrage go on for 2-3 turns and then leave the user confused.
function continueRampage(context: TurnContext, side: SideKey, move: BattleMove): void {
	const user = context.sides[side];
	const rampage = user.volatile.rampage;
	if (!rampage) {
		user.volatile.rampage = { moveId: move.id, turns: context.rng(1, 3) };
		return;
	}
	if (rampage.turns > 1) {
		rampage.turns -= 1;
		return;
	}
	user.volatile.rampage = undefined;
	if (context.alive(side)) {
		confuse(context, side, false);
	}
}

function statusMove(context: TurnContext, side: SideKey, move: BattleMove, effect: MoveEffect): void {
	const targetSide = context.other(side);
	const user = context.sides[side];
	const target = context.sides[targetSide];

	if (effect.ailment && effect.ailment.status !== 'TRI_ATTACK') {
		inflictStatus(context, targetSide, effect.ailment.status, move, true, effect.powder);
		return;
	}
	if (effect.confuse) {
		confuse(context, targetSide, true);
		return;
	}
	if (effect.leechSeed) {
		if (typesOf(target).includes('grass')) {
			context.events.push({ type: 'NO_EFFECT', side: targetSide });
		} else if (target.volatile.leechSeed) {
			context.events.push({ type: 'FAILED', side });
		} else {
			target.volatile.leechSeed = true;
			context.events.push({ type: 'LEECH_SEED', side: targetSide });
		}
		return;
	}
	if (effect.stats) {
		changeStages(context, effect.stats.target === 'self' ? side : targetSide, effect.stats.changes);
		return;
	}
	if (effect.heal) {
		if (user.currentHp >= user.stats.hp) {
			context.events.push({ type: 'FAILED', side });
			return;
		}
		context.heal(side, Math.floor(user.stats.hp * effect.heal));
		return;
	}
	if (effect.rest) {
		if (user.currentHp >= user.stats.hp) {
			context.events.push({ type: 'FAILED', side });
			return;
		}
		user.status = 'SLEEP';
		// Sleeps exactly two turns and wakes up to act on the third.
		user.sleepTurns = 3;
		user.volatile.toxicCounter = undefined;
		context.events.push({ type: 'STATUS', side, status: 'SLEEP' });
		context.heal(side, user.stats.hp);
		return;
	}
	if (effect.screen) {
		const key = effect.screen === 'REFLECT' ? 'reflectTurns' : 'lightScreenTurns';
		if (user.side[key]) {
			context.events.push({ type: 'FAILED', side });
			return;
		}
		user.side[key] = 5;
		context.events.push({ type: 'SCREEN', side, screen: effect.screen });
		return;
	}
	context.events.push({ type: 'NOTHING_HAPPENED', side });
}

const STATUS_IMMUNE_TYPES: Record<MajorStatus, string[]> = {
	SLEEP: [],
	POISON: ['poison', 'steel'],
	TOXIC: ['poison', 'steel'],
	BURN: ['fire'],
	PARALYSIS: ['electric'],
	FREEZE: ['ice'],
};

// `announceFailure`: a status move tells why it did nothing; a side effect of an attack stays silent.
function inflictStatus(
	context: TurnContext,
	side: SideKey,
	status: MajorStatus,
	move: BattleMove,
	announceFailure: boolean,
	powder = false,
): void {
	const target = context.sides[side];
	const types = typesOf(target);
	const immune = STATUS_IMMUNE_TYPES[status].some((type) => types.includes(type)) ||
		(powder && types.includes('grass')) ||
		(move.damageClass === 'status' && move.type !== 'normal' && typeEffectiveness(move.type, types) === 0);
	if (immune) {
		if (announceFailure) {
			context.events.push({ type: 'NO_EFFECT', side });
		}
		return;
	}
	if (target.status !== null) {
		if (announceFailure) {
			context.events.push({ type: 'FAILED', side: context.other(side) });
		}
		return;
	}
	target.status = status;
	if (status === 'SLEEP') {
		target.sleepTurns = context.rng(2, 5);
		target.volatile.chargingMoveId = undefined;
		target.volatile.invulnerable = undefined;
	}
	if (status === 'TOXIC') {
		target.volatile.toxicCounter = 0;
	}
	context.events.push({ type: 'STATUS', side, status });
}

function confuse(context: TurnContext, side: SideKey, announceFailure: boolean): void {
	const target = context.sides[side];
	if ((target.volatile.confusionTurns ?? 0) > 0) {
		if (announceFailure) {
			context.events.push({ type: 'FAILED', side: context.other(side) });
		}
		return;
	}
	// 2-5 turns; the counter also ticks on the turn the confusion ends.
	target.volatile.confusionTurns = context.rng(3, 7);
	context.events.push({ type: 'CONFUSED', side });
}

function changeStages(context: TurnContext, side: SideKey, changes: Partial<Record<StageStat, number>>): void {
	const combatant = context.sides[side];
	combatant.volatile.stages ??= {};
	for (const [stat, change] of Object.entries(changes) as Array<[StageStat, number]>) {
		const current = combatant.volatile.stages[stat] ?? 0;
		const next = Math.max(-MAX_STAGE, Math.min(MAX_STAGE, current + change));
		combatant.volatile.stages[stat] = next;
		context.events.push({ type: 'STAT_CHANGE', side, stat, change: next - current, stage: next });
	}
}

// Copies the target's types, stats (except HP), stat changes and moves, each move with 5 PP.
function transform(context: TurnContext, side: SideKey): void {
	const user = context.sides[side];
	const target = context.sides[context.other(side)];
	if (user.volatile.transform || target.volatile.transform) {
		context.events.push({ type: 'FAILED', side });
		return;
	}
	const moves = activeMoves(target).map((move) => ({ ...move }));
	user.volatile.transform = {
		types: [...typesOf(target)],
		stats: { ...target.stats, hp: user.stats.hp },
		moves,
		pp: Object.fromEntries(moves.map(({ id }) => [String(id), 5])),
	};
	user.volatile.stages = { ...(target.volatile.stages ?? {}) };
	context.events.push({ type: 'TRANSFORM', side, into: target.name });
}

// Burn, poison, Leech Seed and binding moves hurt at the end of the turn.
function endOfTurn(context: TurnContext, side: SideKey): void {
	const combatant = context.sides[side];
	if (!context.alive(side)) {
		return;
	}
	const maxHp = combatant.stats.hp;
	if (combatant.status === 'BURN') {
		context.damage(side, Math.max(1, Math.floor(maxHp / 16)), 'BURN');
	} else if (combatant.status === 'POISON') {
		context.damage(side, Math.max(1, Math.floor(maxHp / 8)), 'POISON');
	} else if (combatant.status === 'TOXIC') {
		combatant.volatile.toxicCounter = Math.min(15, (combatant.volatile.toxicCounter ?? 0) + 1);
		context.damage(side, Math.max(1, Math.floor((maxHp * combatant.volatile.toxicCounter) / 16)), 'POISON');
	}
	if (context.alive(side) && combatant.volatile.leechSeed) {
		const drained = context.damage(side, Math.max(1, Math.floor(maxHp / 8)), 'LEECH_SEED');
		const seeder = context.other(side);
		if (context.alive(seeder)) {
			context.heal(seeder, drained);
		}
	}
	if (context.alive(side) && (combatant.volatile.trapTurns ?? 0) > 0) {
		context.damage(side, Math.max(1, Math.floor(maxHp / 8)), 'TRAP');
		combatant.volatile.trapTurns = (combatant.volatile.trapTurns ?? 1) - 1 || undefined;
	}
	if (context.alive(side) && combatant.side.leftovers) {
		context.heal(side, Math.max(1, Math.floor(maxHp / 16)), 'LEFTOVERS');
	}
}

// The wild Pokémon's (and boss's) choice: strong, effective hits most of the time, with some status
// moves and healing when they make sense.
export function chooseAiMove(user: Combatant, target: Combatant, rng: Rng = defaultRng): number {
	const locked = lockedMoveId(user);
	if (locked !== null) {
		return locked;
	}
	const pp = activePp(user);
	const usable = activeMoves(user).filter(({ id }) => (pp[String(id)] ?? 0) > 0);
	if (usable.length === 0) {
		return STRUGGLE.id;
	}
	const scored = usable.map((move) => ({ move, score: scoreMove(user, target, move) }));
	const best = scored.reduce((top, entry) => (entry.score > top.score ? entry : top));
	if (rng(0, 100) < 70 && best.score > 0) {
		return best.move.id;
	}
	const reasonable = scored.filter(({ score }) => score > 0);
	const pool = reasonable.length > 0 ? reasonable : scored;
	return pool[rng(0, pool.length)].move.id;
}

function scoreMove(user: Combatant, target: Combatant, move: BattleMove): number {
	const effect = getMoveEffect(move.name);
	const targetTypes = typesOf(target);
	const power = effect.power ?? move.power ?? 0;
	// Explosion is a last resort: it knocks the user out.
	if (effect.selfDestruct) {
		return user.currentHp < user.stats.hp / 4 ? power : 0;
	}
	if (power > 0 || effect.fixedDamage !== undefined) {
		const effectiveness = typeEffectiveness(move.type, targetTypes);
		const stab = typesOf(user).includes(move.type) ? 1.5 : 1;
		const accuracy = (move.accuracy ?? 100) / 100;
		const base = effect.fixedDamage !== undefined ? 60 : power;
		return base * effectiveness * stab * accuracy;
	}
	if (effect.ohko) {
		return target.level > user.level ? 0 : 30;
	}
	if (effect.ailment && effect.ailment.status !== 'TRI_ATTACK') {
		const immune = STATUS_IMMUNE_TYPES[effect.ailment.status].some((type) => targetTypes.includes(type)) ||
			(effect.powder && targetTypes.includes('grass'));
		return target.status === null && !immune ? 45 : 0;
	}
	if (effect.confuse) {
		return (target.volatile.confusionTurns ?? 0) > 0 ? 0 : 35;
	}
	if (effect.leechSeed) {
		return target.volatile.leechSeed || targetTypes.includes('grass') ? 0 : 40;
	}
	if (effect.heal || effect.rest) {
		return user.currentHp < user.stats.hp / 2 ? 80 : 0;
	}
	if (effect.screen) {
		const active = effect.screen === 'REFLECT' ? user.side.reflectTurns : user.side.lightScreenTurns;
		return active ? 0 : 25;
	}
	if (effect.stats) {
		const [stat, change] = Object.entries(effect.stats.changes)[0] as [StageStat, number];
		const holder = effect.stats.target === 'self' ? user : target;
		const current = stage(holder, stat);
		return (change > 0 && current < 2) || (change < 0 && current > -2) ? 30 : 0;
	}
	return effect.metronome ? 40 : effect.transform ? 20 : 0;
}

// How well a move hits the target, for the client to label it (status moves have none).
export function moveEffectiveness(move: BattleMove, targetTypes: string[]): number | null {
	const effect = getMoveEffect(move.name);
	const damaging = (effect.power ?? move.power ?? 0) > 0 || effect.fixedDamage !== undefined || effect.ohko;
	return damaging ? typeEffectiveness(move.type, targetTypes) : null;
}
