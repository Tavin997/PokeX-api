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
