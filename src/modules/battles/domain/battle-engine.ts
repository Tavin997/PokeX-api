import { randomInt } from 'node:crypto';
import { BattleMove } from './battle-rules';
import { StatTable } from './battle-stats';
import { getMoveEffect, MajorStatus, MoveEffect, StageStat, STRUGGLE_MOVE_ID, Weather } from './move-effects';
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
	// Protect/Detect this turn, and whether it was used last turn (a second use in a row fails).
	protected?: boolean;
	protectUsed?: boolean;
	// Endure this turn: survives any hit with 1 HP.
	enduring?: boolean;
	// Curse from a Ghost: loses 1/4 of the HP every turn.
	cursed?: boolean;
	// Yawn: falls asleep at the end of the next turn.
	drowsyTurns?: number;
	ingrain?: boolean;
	// Lock-On / Mind Reader: the next move cannot miss.
	lockOn?: boolean;
	// Choice Band: the first move used is the only one until the Pokémon leaves.
	choiceMoveId?: number;
	// Turns already played since it came in (Fake Out only works on the first).
	activeTurns?: number;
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
	// Mist: the opponent cannot lower this side's stats; Safeguard: nor give it a status.
	mistTurns?: number;
	safeguardTurns?: number;
	// The weather is the same on both sides (each side keeps a copy, the engine keeps them equal).
	weather?: { kind: Weather; turns: number };
}

// Items a Pokémon holds (items/domain): they work in the campaign and online.
export type HeldItemKind =
	| 'LEFTOVERS'
	| 'FOCUS_BAND'
	| 'QUICK_CLAW'
	| 'KINGS_ROCK'
	| 'SHELL_BELL'
	| 'CHOICE_BAND'
	| 'BRIGHT_POWDER'
	| 'LUCKY_EGG'
	| 'AMULET_COIN'
	| 'TYPE_BOOST';

export interface HeldItem {
	held: HeldItemKind;
	// TYPE_BOOST: moves of this type deal 10% more.
	type?: string;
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
	heldItem?: HeldItem | null;
}

export type SideKey = 'A' | 'B';
export type CantMoveReason = 'SLEEP' | 'FREEZE' | 'PARALYSIS' | 'FLINCH' | 'RECHARGE' | 'CONFUSION';
export type DamageSource =
	| 'MOVE'
	| 'RECOIL'
	| 'CONFUSION'
	| 'POISON'
	| 'BURN'
	| 'LEECH_SEED'
	| 'TRAP'
	| 'CRASH'
	| 'WEATHER'
	| 'CURSE';
export type HealSource = 'LEFTOVERS' | 'INGRAIN' | 'SHELL_BELL' | 'ITEM';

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
	| { type: 'HEAL'; side: SideKey; amount: number; currentHp: number; source?: HealSource }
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
	| { type: 'PROTECTED'; side: SideKey }
	| { type: 'ENDURED'; side: SideKey }
	| { type: 'WEATHER'; weather: Weather; ended: boolean }
	| { type: 'HAZE' }
	| { type: 'SIDE_CONDITION'; side: SideKey; condition: 'MIST' | 'SAFEGUARD' }
	| { type: 'DROWSY'; side: SideKey }
	| { type: 'LOCK_ON'; side: SideKey }
	| { type: 'QUICK_CLAW'; side: SideKey }
	// The trainer used an item instead of a move (the campaign adds it before the turn).
	| { type: 'ITEM'; side: SideKey; itemName: string; displayName: string; targetName: string }
	| { type: 'PP_RESTORED'; side: SideKey; moveId: number; amount: number }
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

// A side's choice for the turn: a move, or `skip` when the trainer used an item instead.
export interface TurnSide {
	combatant: Combatant;
	moveId: number | null;
	skip?: boolean;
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

// Choice Band: the move it is stuck with, while it still has PP.
export function choiceLockedMoveId(combatant: Combatant): number | null {
	const moveId = combatant.volatile.choiceMoveId;
	if (moveId === undefined || combatant.heldItem?.held !== 'CHOICE_BAND') {
		return null;
	}
	return (activePp(combatant)[String(moveId)] ?? 0) > 0 ? moveId : null;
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
	const choice = choiceLockedMoveId(combatant);
	if (choice !== null && choice !== moveId) {
		return false;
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
	private readonly enduredSides: SideKey[] = [];
	// Damage each side took from moves this turn (Counter, Mirror Coat, Focus Punch).
	readonly hitBy: Partial<Record<SideKey, { amount: number; physical: boolean }>> = {};
	weather: { kind: Weather; turns: number } | undefined;

	constructor(
		readonly sides: Record<SideKey, Combatant>,
		readonly rng: Rng,
		readonly moveCatalog: BattleMove[],
	) {
		this.weather = sides.A.side.weather ?? sides.B.side.weather;
	}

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

	heal(side: SideKey, amount: number, source?: HealSource) {
		const combatant = this.sides[side];
		const healed = Math.min(combatant.stats.hp - combatant.currentHp, Math.max(0, amount));
		if (healed > 0) {
			combatant.currentHp += healed;
			this.events.push({ type: 'HEAL', side, amount: healed, currentHp: combatant.currentHp, ...(source ? { source } : {}) });
		}
		return healed;
	}

	// A move that would knock out a Pokémon with more than 1 HP leaves it at 1: Endure, the
	// campaign's Focus Band perk (once per battle) or a held Focus Band (10%).
	holdOn(side: SideKey, amount: number): number {
		const target = this.sides[side];
		if (target.currentHp <= 1 || amount < target.currentHp) {
			return amount;
		}
		if (target.volatile.enduring) {
			if (!this.enduredSides.includes(side)) {
				this.enduredSides.push(side);
			}
			return target.currentHp - 1;
		}
		if (target.side.focusBand) {
			target.side.focusBand = false;
			this.focusBandSides.push(side);
			return target.currentHp - 1;
		}
		if (target.heldItem?.held === 'FOCUS_BAND' && chance(this.rng, 10)) {
			this.focusBandSides.push(side);
			return target.currentHp - 1;
		}
		return amount;
	}

	// The Focus Band and Endure events go right after the hit they softened.
	flushFocusBand() {
		for (const side of this.enduredSides.splice(0)) {
			this.events.push({ type: 'ENDURED', side });
		}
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
// A side that used an item has no move.
function selectMove(combatant: Combatant, requestedMoveId: number | null, skip = false): { move: BattleMove | null; forced: boolean } {
	if (skip) {
		return { move: null, forced: false };
	}
	const locked = lockedMoveId(combatant);
	const moves = activeMoves(combatant);
	if (locked !== null) {
		return { move: moves.find(({ id }) => id === locked) ?? STRUGGLE, forced: true };
	}
	if (mustRecharge(combatant)) {
		return { move: STRUGGLE, forced: true };
	}
	const pp = activePp(combatant);
	const requested = choiceLockedMoveId(combatant) ?? requestedMoveId;
	const move = moves.find(({ id }) => id === requested && (pp[String(id)] ?? 0) > 0);
	if (!move) {
		return { move: STRUGGLE, forced: false };
	}
	pp[String(move.id)] -= 1;
	return { move, forced: false };
}

// Using an item comes before any move.
const ITEM_PRIORITY = 7;

function priorityOf(move: BattleMove | null): number {
	return move === null ? ITEM_PRIORITY : getMoveEffect(move).priority ?? 0;
}

// Higher priority first, then the faster Pokémon (a Quick Claw may jump ahead); ties are random.
function firstSide(context: TurnContext, moves: Record<SideKey, BattleMove | null>): SideKey {
	const priorityA = priorityOf(moves.A);
	const priorityB = priorityOf(moves.B);
	if (priorityA !== priorityB) {
		return priorityA > priorityB ? 'A' : 'B';
	}
	if (moves.A !== null && moves.B !== null) {
		const claws = (['A', 'B'] as const).filter((side) =>
			context.sides[side].heldItem?.held === 'QUICK_CLAW' && chance(context.rng, 20));
		if (claws.length === 1) {
			context.events.push({ type: 'QUICK_CLAW', side: claws[0] });
			return claws[0];
		}
	}
	const speedA = effectiveSpeed(context.sides.A);
	const speedB = effectiveSpeed(context.sides.B);
	if (speedA === speedB) {
		return context.rng(0, 2) === 0 ? 'A' : 'B';
	}
	return speedA > speedB ? 'A' : 'B';
}

export function resolveBattleTurn(
	sideA: TurnSide,
	sideB: TurnSide,
	options: TurnOptions = {},
): TurnResult {
	const context = new TurnContext(
		{ A: clone(sideA.combatant), B: clone(sideB.combatant) },
		options.rng ?? defaultRng,
		options.moveCatalog ?? [],
	);
	const selected = {
		A: selectMove(context.sides.A, sideA.moveId, sideA.skip),
		B: selectMove(context.sides.B, sideB.moveId, sideB.skip),
	};
	const first = firstSide(context, { A: selected.A.move, B: selected.B.move });
	const order: SideKey[] = [first, context.other(first)];
	const protectedBefore = {
		A: context.sides.A.volatile.protectUsed === true,
		B: context.sides.B.volatile.protectUsed === true,
	};
	for (const side of order) {
		context.sides[side].volatile.protectUsed = false;
	}

	for (const side of order) {
		const move = selected[side].move;
		if (move && context.alive(side) && context.alive(context.other(side))) {
			useMove(context, side, move, protectedBefore[side]);
		}
	}
	endOfTurnWeather(context, order);
	for (const side of order) {
		endOfTurn(context, side);
	}
	for (const side of order) {
		const combatant = context.sides[side];
		combatant.volatile.flinched = false;
		combatant.volatile.protected = undefined;
		combatant.volatile.enduring = undefined;
		combatant.volatile.protectUsed = combatant.volatile.protectUsed || undefined;
		combatant.volatile.activeTurns = (combatant.volatile.activeTurns ?? 0) + 1;
		combatant.side.reflectTurns = countDown(combatant.side.reflectTurns);
		combatant.side.lightScreenTurns = countDown(combatant.side.lightScreenTurns);
		combatant.side.mistTurns = countDown(combatant.side.mistTurns);
		combatant.side.safeguardTurns = countDown(combatant.side.safeguardTurns);
		combatant.side.weather = context.weather ? { ...context.weather } : undefined;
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

function useMove(context: TurnContext, side: SideKey, move: BattleMove, protectedLastTurn: boolean): void {
	if (!canAct(context, side)) {
		return;
	}
	const user = context.sides[side];
	if (user.heldItem?.held === 'CHOICE_BAND' && move.id !== STRUGGLE.id && user.volatile.choiceMoveId === undefined) {
		user.volatile.choiceMoveId = move.id;
	}
	context.events.push({ type: 'MOVE', side, moveId: move.id, moveName: move.name });
	executeMove(context, side, move, false, protectedLastTurn);
}

// `called`: chosen by Metronome, so it hits at once (no charging turn or rampage to lock in).
function executeMove(context: TurnContext, side: SideKey, move: BattleMove, called = false, protectedLastTurn = false): void {
	const targetSide = context.other(side);
	const user = context.sides[side];
	const target = context.sides[targetSide];
	const baseEffect = getMoveEffect(move);
	const skipsCharge = called || (baseEffect.sunSkipsCharge === true && context.weather?.kind === 'SUN');
	const effect: MoveEffect = skipsCharge ? { ...baseEffect, charge: undefined, rampage: called ? undefined : baseEffect.rampage } : baseEffect;

	if (
		(effect.firstTurnOnly && (user.volatile.activeTurns ?? 0) > 0) ||
		(effect.failsIfHit && context.hitBy[side] !== undefined) ||
		((effect.protect || effect.endure) && protectedLastTurn)
	) {
		context.events.push({ type: 'FAILED', side });
		return;
	}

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

	const isDamaging = (effect.power ?? move.power ?? 0) > 0 || effect.fixedDamage !== undefined || effect.ohko ||
		effect.counter !== undefined || effect.lowHpPower || effect.magnitude;
	const targetsOpponent = isDamaging || effect.ailment !== undefined || effect.confuse !== undefined ||
		effect.leechSeed || effect.transform || effect.stats?.target === 'target';

	if (targetsOpponent && !isDamaging && effect.transform) {
		transform(context, side);
		return;
	}
	if (targetsOpponent && target.volatile.protected) {
		context.events.push({ type: 'PROTECTED', side: targetSide });
		user.volatile.rampage = undefined;
		return;
	}
	if (targetsOpponent && target.volatile.invulnerable) {
		context.events.push({ type: 'MISS', side });
		return;
	}
	const sureHit = user.volatile.lockOn === true || (effect.rainNeverMisses === true && context.weather?.kind === 'RAIN');
	if (targetsOpponent) {
		user.volatile.lockOn = undefined;
	}
	if (targetsOpponent && !effect.ohko && !sureHit && !hits(context, user, target, move)) {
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
	) * (target.heldItem?.held === 'BRIGHT_POWDER' ? 0.9 : 1);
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

// Rain powers Water and weakens Fire; sun does the opposite.
function weatherMultiplier(weather: Weather | undefined, type: string): number {
	if (weather === 'RAIN') {
		return type === 'water' ? 1.5 : type === 'fire' ? 0.5 : 1;
	}
	if (weather === 'SUN') {
		return type === 'fire' ? 1.5 : type === 'water' ? 0.5 : 1;
	}
	return 1;
}

export function calculateDamage(
	context: { rng: Rng; weather?: { kind: Weather } },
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
	const choiceBand = physical && user.heldItem?.held === 'CHOICE_BAND' ? 1.5 : 1;
	const attack = Math.floor(statValue(user, physical ? 'attack' : 'special-attack') * choiceBand);
	const defense = statValue(target, physical ? 'defense' : 'special-defense');
	let damage = Math.floor(Math.floor((Math.floor((2 * user.level) / 5 + 2) * power * attack) / defense) / 50) + 2;
	if (typesOf(user).includes(move.type)) {
		damage *= 1.5;
	}
	if (user.heldItem?.held === 'TYPE_BOOST' && user.heldItem.type === move.type) {
		damage *= 1.1;
	}
	damage *= weatherMultiplier(context.weather?.kind, move.type);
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

function fixedDamage(context: TurnContext, user: Combatant, target: Combatant, effect: MoveEffect): number {
	if (effect.fixedDamage === 'LEVEL') {
		return user.level;
	}
	if (effect.fixedDamage === 'HALF') {
		return Math.max(1, Math.floor(target.currentHp / 2));
	}
	if (effect.fixedDamage === 'ENDEAVOR') {
		return Math.max(0, target.currentHp - user.currentHp);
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
	const countered = effect.counter ? context.hitBy[side] : undefined;
	if (effect.counter && (!countered || countered.physical !== (effect.counter === 'physical'))) {
		context.events.push({ type: 'FAILED', side });
		return;
	}
	if (effect.fixedDamage === 'ENDEAVOR' && target.currentHp <= user.currentHp) {
		context.events.push({ type: 'FAILED', side });
		return;
	}
	const power = movePower(context, user, move, effect);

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
			const raw = countered
				? countered.amount * 2
				: effect.fixedDamage !== undefined
					? fixedDamage(context, user, target, effect)
					: calculateDamage(context, user, target, move, effectiveness, power);
			// False Swipe always leaves the target with at least 1 HP.
			const amount = effect.falseSwipe ? Math.min(raw, target.currentHp - 1) : raw;
			const before = target.currentHp;
			target.currentHp = Math.max(0, target.currentHp - context.holdOn(targetSide, amount));
			dealt += before - target.currentHp;
			landed += 1;
		}
		if (dealt > 0) {
			context.hitBy[targetSide] = { amount: dealt, physical: move.damageClass === 'physical' };
		}
		context.events.push({
			type: 'DAMAGE',
			side: targetSide,
			amount: dealt,
			currentHp: target.currentHp,
			source: 'MOVE',
			effectiveness: effect.fixedDamage !== undefined || countered ? 1 : effectiveness,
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
	if (user.heldItem?.held === 'SHELL_BELL' && dealt > 0 && context.alive(side)) {
		context.heal(side, Math.max(1, Math.floor(dealt / 8)), 'SHELL_BELL');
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
	if (!effect.flinch && user.heldItem?.held === 'KINGS_ROCK' && chance(context.rng, 10)) {
		target.volatile.flinched = true;
	}
	if (effect.stats && chance(context.rng, effect.stats.chance) && (effect.stats.target === 'self' || !target.side.mistTurns)) {
		changeStages(context, effect.stats.target === 'self' ? side : targetSide, effect.stats.changes);
	}
}

// Power after the move's own rules: Facade, Flail/Reversal and Magnitude.
function movePower(context: TurnContext, user: Combatant, move: BattleMove, effect: MoveEffect): number {
	const power = effect.power ?? move.power ?? 0;
	if (effect.facade && user.status !== null) {
		return power * 2;
	}
	if (effect.lowHpPower) {
		const ratio = Math.floor((48 * user.currentHp) / user.stats.hp);
		return ratio <= 1 ? 200 : ratio <= 4 ? 150 : ratio <= 9 ? 100 : ratio <= 16 ? 80 : ratio <= 32 ? 40 : 20;
	}
	if (effect.magnitude) {
		const roll = context.rng(0, 100);
		return roll < 5 ? 10 : roll < 15 ? 30 : roll < 35 ? 50 : roll < 65 ? 70 : roll < 85 ? 90 : roll < 95 ? 110 : 150;
	}
	return power;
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
	// Swagger and Flatter raise the target's attack and confuse it.
	if (effect.confuse && effect.stats?.target === 'target') {
		changeStages(context, targetSide, effect.stats.changes);
		confuse(context, targetSide, false);
		return;
	}
	if (effect.confuse) {
		confuse(context, targetSide, true);
		return;
	}
	if (specialStatusMove(context, side, effect)) {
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
		const self = effect.stats.target === 'self';
		if (!self && target.side.mistTurns && Object.values(effect.stats.changes).some((change) => change < 0)) {
			context.events.push({ type: 'SIDE_CONDITION', side: targetSide, condition: 'MIST' });
			return;
		}
		changeStages(context, self ? side : targetSide, effect.stats.changes);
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

// Protect, weather, Haze and the other gen 3 status moves; false when the effect is none of them.
function specialStatusMove(context: TurnContext, side: SideKey, effect: MoveEffect): boolean {
	const targetSide = context.other(side);
	const user = context.sides[side];
	const target = context.sides[targetSide];
	if (effect.protect) {
		user.volatile.protected = true;
		user.volatile.protectUsed = true;
		return true;
	}
	if (effect.endure) {
		user.volatile.enduring = true;
		user.volatile.protectUsed = true;
		return true;
	}
	if (effect.haze) {
		user.volatile.stages = undefined;
		target.volatile.stages = undefined;
		context.events.push({ type: 'HAZE' });
		return true;
	}
	if (effect.mist || effect.safeguard) {
		const key = effect.mist ? 'mistTurns' : 'safeguardTurns';
		if (user.side[key]) {
			context.events.push({ type: 'FAILED', side });
		} else {
			user.side[key] = 5;
			context.events.push({ type: 'SIDE_CONDITION', side, condition: effect.mist ? 'MIST' : 'SAFEGUARD' });
		}
		return true;
	}
	if (effect.bellyDrum) {
		const cost = Math.floor(user.stats.hp / 2);
		if (user.currentHp <= cost || stage(user, 'attack') >= MAX_STAGE) {
			context.events.push({ type: 'FAILED', side });
			return true;
		}
		context.damage(side, cost, 'RECOIL');
		changeStages(context, side, { attack: MAX_STAGE * 2 });
		return true;
	}
	if (effect.curse) {
		if (typesOf(user).includes('ghost')) {
			if (target.volatile.cursed) {
				context.events.push({ type: 'FAILED', side });
				return true;
			}
			context.damage(side, Math.max(1, Math.floor(user.stats.hp / 2)), 'RECOIL');
			target.volatile.cursed = true;
			return true;
		}
		changeStages(context, side, { speed: -1, attack: 1, defense: 1 });
		return true;
	}
	if (effect.weather) {
		if (context.weather?.kind === effect.weather) {
			context.events.push({ type: 'FAILED', side });
			return true;
		}
		context.weather = { kind: effect.weather, turns: 5 };
		context.events.push({ type: 'WEATHER', weather: effect.weather, ended: false });
		return true;
	}
	if (effect.cureSelf) {
		const status = user.status;
		if (status === null || !effect.cureSelf.includes(status)) {
			context.events.push({ type: 'FAILED', side });
			return true;
		}
		user.status = null;
		user.sleepTurns = 0;
		context.events.push({ type: 'STATUS_CURED', side, status });
		return true;
	}
	if (effect.psychUp) {
		user.volatile.stages = { ...(target.volatile.stages ?? {}) };
		context.events.push({ type: 'STAT_CHANGE', side, stat: 'attack', change: 0, stage: stage(user, 'attack') });
		return true;
	}
	if (effect.yawn) {
		if (target.status !== null || target.volatile.drowsyTurns || target.side.safeguardTurns) {
			context.events.push({ type: 'FAILED', side });
			return true;
		}
		target.volatile.drowsyTurns = 2;
		context.events.push({ type: 'DROWSY', side: targetSide });
		return true;
	}
	if (effect.ingrain) {
		if (user.volatile.ingrain) {
			context.events.push({ type: 'FAILED', side });
			return true;
		}
		user.volatile.ingrain = true;
		return true;
	}
	if (effect.lockOn) {
		user.volatile.lockOn = true;
		context.events.push({ type: 'LOCK_ON', side });
		return true;
	}
	return false;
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
	if (target.side.safeguardTurns) {
		if (announceFailure) {
			context.events.push({ type: 'SIDE_CONDITION', side, condition: 'SAFEGUARD' });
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

// Sandstorm and hail hurt the Pokémon that do not resist them; the weather lasts five turns.
const WEATHER_IMMUNE_TYPES: Partial<Record<Weather, string[]>> = {
	SANDSTORM: ['rock', 'ground', 'steel'],
	HAIL: ['ice'],
};

function endOfTurnWeather(context: TurnContext, order: SideKey[]): void {
	const weather = context.weather;
	if (!weather) {
		return;
	}
	const immune = WEATHER_IMMUNE_TYPES[weather.kind];
	if (immune) {
		for (const side of order) {
			const combatant = context.sides[side];
			if (context.alive(side) && !typesOf(combatant).some((type) => immune.includes(type))) {
				context.damage(side, Math.max(1, Math.floor(combatant.stats.hp / 16)), 'WEATHER');
			}
		}
	}
	if (weather.turns <= 1) {
		context.weather = undefined;
		context.events.push({ type: 'WEATHER', weather: weather.kind, ended: true });
	} else {
		weather.turns -= 1;
	}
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
	if (context.alive(side) && combatant.volatile.cursed) {
		context.damage(side, Math.max(1, Math.floor(maxHp / 4)), 'CURSE');
	}
	if (context.alive(side) && combatant.volatile.ingrain) {
		context.heal(side, Math.max(1, Math.floor(maxHp / 16)), 'INGRAIN');
	}
	if (context.alive(side) && (combatant.side.leftovers || combatant.heldItem?.held === 'LEFTOVERS')) {
		context.heal(side, Math.max(1, Math.floor(maxHp / 16)), 'LEFTOVERS');
	}
	if (context.alive(side) && combatant.volatile.drowsyTurns) {
		combatant.volatile.drowsyTurns -= 1;
		if (combatant.volatile.drowsyTurns === 0) {
			combatant.volatile.drowsyTurns = undefined;
			if (combatant.status === null && !combatant.side.safeguardTurns) {
				combatant.status = 'SLEEP';
				combatant.sleepTurns = context.rng(2, 5);
				context.events.push({ type: 'STATUS', side, status: 'SLEEP' });
			}
		}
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
	const effect = getMoveEffect(move);
	const targetTypes = typesOf(target);
	// Flail, Reversal and Magnitude vary: valued as a middle power.
	const power = effect.lowHpPower || effect.magnitude ? 70 : effect.power ?? move.power ?? 0;
	if (effect.counter) {
		return 25;
	}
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
	if (effect.weather) {
		return target.currentHp > 0 && !targetWeatherActive(user, effect.weather) ? 15 : 0;
	}
	if (effect.protect || effect.endure || effect.haze || effect.yawn || effect.curse) {
		return 15;
	}
	return effect.metronome ? 40 : effect.transform ? 20 : 0;
}

function targetWeatherActive(user: Combatant, weather: Weather): boolean {
	return user.side.weather?.kind === weather;
}

// How well a move hits the target, for the client to label it (status moves have none).
export function moveEffectiveness(move: BattleMove, targetTypes: string[]): number | null {
	const effect = getMoveEffect(move);
	const damaging = (effect.power ?? move.power ?? 0) > 0 || effect.fixedDamage !== undefined || effect.ohko ||
		effect.counter !== undefined || effect.lowHpPower || effect.magnitude;
	return damaging ? typeEffectiveness(move.type, targetTypes) : null;
}
