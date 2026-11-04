import { MoveEffect } from './move-effects';

// A Pokémon uses up to four of the moves it has learned, as in FireRed.
export const MAX_BATTLE_MOVES = 4;

export interface BattleMove {
	id: number;
	name: string;
	power: number | null;
	accuracy: number | null;
	pp: number | null;
	type: string;
	damageClass: string;
	// Derived from the PokéAPI metadata (Move.effect); MOVE_EFFECTS overrides it by name.
	effect?: MoveEffect;
}

type StoredMove = Omit<BattleMove, 'effect'> & { effect?: unknown };

export function toBattleMove(move: StoredMove): BattleMove {
	return {
		id: move.id,
		name: move.name,
		power: move.power,
		accuracy: move.accuracy,
		pp: move.pp,
		type: move.type,
		damageClass: move.damageClass,
		...(isMoveEffect(move.effect) && Object.keys(move.effect).length > 0 ? { effect: move.effect } : {}),
	};
}

// The moves in the order given by `moveIds` (the ones not found are left out).
export function toBattleMoves(moveIds: number[], moves: StoredMove[]): BattleMove[] {
	const byId = new Map(moves.map((move) => [move.id, move]));
	return moveIds.flatMap((id) => {
		const move = byId.get(id);
		return move ? [toBattleMove(move)] : [];
	});
}

export function initialPp(moves: BattleMove[]): Record<string, number> {
	return Object.fromEntries(moves.map((move) => [String(move.id), move.pp ?? 1]));
}

function isMoveEffect(value: unknown): value is MoveEffect {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
