import { randomInt } from 'node:crypto';

export const BATTLE_MOVE_COUNT = 6;

export interface BattleMove {
	id: number;
	name: string;
	power: number | null;
	accuracy: number | null;
	pp: number | null;
	type: string;
	damageClass: string;
}

export interface BattleCombatant {
	stats: unknown;
	types: unknown;
	level: number;
}

export interface TurnSide {
	combatant: BattleCombatant;
	currentHp: number;
	move: BattleMove;
}

export interface TurnResolution {
	firstSide: 'A' | 'B';
	sideA: { currentHp: number; damageDealt: number };
	sideB: { currentHp: number; damageDealt: number };
}

export const NO_MOVE: BattleMove = {
	id: 0,
	name: 'no-move',
	power: null,
	accuracy: 100,
	pp: 0,
	type: 'normal',
	damageClass: 'status',
};

export function toBattleMoves(pokemon: { moves: Array<{ move: BattleMove }> }): BattleMove[] {
	return pokemon.moves.map(({ move }) => ({
		id: move.id,
		name: move.name,
		power: move.power,
		accuracy: move.accuracy,
		pp: move.pp,
		type: move.type,
		damageClass: move.damageClass,
	}));
}

export function initialPp(moves: BattleMove[]): Record<string, number> {
	return Object.fromEntries(moves.map((move) => [String(move.id), move.pp ?? 1]));
}

export function getStat(stats: unknown, name: string): number {
	if (!Array.isArray(stats)) {
		throw new Error('Os atributos de batalha do Pokémon são inválidos');
	}
	const stat = stats.find((entry) =>
		typeof entry === 'object' && entry !== null && 'name' in entry && entry.name === name,
	);
	if (
		typeof stat !== 'object' ||
		stat === null ||
		!('baseStat' in stat) ||
		typeof stat.baseStat !== 'number'
	) {
		throw new Error(`O Pokémon não possui o atributo ${name}`);
	}
	return stat.baseStat;
}

export function attacksFirst(a: { stats: unknown }, b: { stats: unknown }): boolean {
	const speedA = getStat(a.stats, 'speed');
	const speedB = getStat(b.stats, 'speed');
	return speedA === speedB ? randomInt(2) === 0 : speedA > speedB;
}

export function calculateDamage(
	attacker: BattleCombatant,
	move: BattleMove,
	defender: { stats: unknown },
): number {
	const power = move.power;
	if (move.id === NO_MOVE.id || power === null || power <= 0) {
		return 0;
	}
	if (move.accuracy !== null && randomInt(1, 101) > move.accuracy) {
		return 0;
	}

	const isPhysical = move.damageClass === 'physical';
	const attack = getStat(attacker.stats, isPhysical ? 'attack' : 'special-attack');
	const defense = Math.max(1, getStat(defender.stats, isPhysical ? 'defense' : 'special-defense'));
	let damage = Math.floor((((2 * attacker.level) / 5 + 2) * power * attack / defense) / 50) + 2;
	if (Array.isArray(attacker.types) && attacker.types.includes(move.type)) {
		damage = Math.floor(damage * 1.5);
	}
	return Math.max(1, damage + randomInt(-2, 3));
}

// The faster side attacks first; a side knocked out before acting does not attack.
export function resolveTurn(sideA: TurnSide, sideB: TurnSide): TurnResolution {
	const aFirst = attacksFirst(sideA.combatant, sideB.combatant);
	let hpA = sideA.currentHp;
	let hpB = sideB.currentHp;
	let damageByA = 0;
	let damageByB = 0;

	if (hpA > 0 && hpB > 0) {
		if (aFirst) {
			damageByA = calculateDamage(sideA.combatant, sideA.move, sideB.combatant);
			hpB = Math.max(0, hpB - damageByA);
			if (hpB > 0) {
				damageByB = calculateDamage(sideB.combatant, sideB.move, sideA.combatant);
				hpA = Math.max(0, hpA - damageByB);
			}
		} else {
			damageByB = calculateDamage(sideB.combatant, sideB.move, sideA.combatant);
			hpA = Math.max(0, hpA - damageByB);
			if (hpA > 0) {
				damageByA = calculateDamage(sideA.combatant, sideA.move, sideB.combatant);
				hpB = Math.max(0, hpB - damageByA);
			}
		}
	}

	return {
		firstSide: aFirst ? 'A' : 'B',
		sideA: { currentHp: hpA, damageDealt: damageByA },
		sideB: { currentHp: hpB, damageDealt: damageByB },
	};
}
