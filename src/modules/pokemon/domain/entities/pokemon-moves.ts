import { MAX_BATTLE_MOVES } from '../../../battles/domain/battle-rules';

// A move a species learns on reaching a level (FireRed learnset).
export interface LevelUpMove {
	level: number;
	moveId: number;
}

// The moves a Pokémon uses in battle (up to four) and every move it has learned.
export interface MoveSet {
	moveIds: number[];
	knownMoveIds: number[];
}

// A move learned on leveling up or from a TM; `equipped` when there was a free slot.
export interface LearnedMove {
	moveId: number;
	equipped: boolean;
}

// A Pokémon created at this level knows every level-up move up to it and uses the last four
// learned, as a wild Pokémon does in the games.
export function defaultMoveSet(levelUp: LevelUpMove[], level: number): MoveSet {
	const knownMoveIds: number[] = [];
	for (const entry of [...levelUp].sort((a, b) => a.level - b.level)) {
		if (entry.level <= level && !knownMoveIds.includes(entry.moveId)) {
			knownMoveIds.push(entry.moveId);
		}
	}
	return { knownMoveIds, moveIds: knownMoveIds.slice(-MAX_BATTLE_MOVES) };
}

// Level-up moves reached when going from `fromLevel` (exclusive) to `toLevel` (inclusive).
export function movesLearnedBetween(levelUp: LevelUpMove[], fromLevel: number, toLevel: number): number[] {
	return [...new Set(levelUp
		.filter(({ level }) => level > fromLevel && level <= toLevel)
		.sort((a, b) => a.level - b.level)
		.map(({ moveId }) => moveId))];
}

// New moves join the known ones; each fills a free battle slot while there is one. With four in
// use, the trainer swaps them later (`chooseMoves`).
export function learnMoves(current: MoveSet, moveIds: number[]): MoveSet & { learned: LearnedMove[] } {
	const knownMoveIds = [...current.knownMoveIds];
	const battleMoveIds = [...current.moveIds];
	const learned: LearnedMove[] = [];
	for (const moveId of moveIds) {
		if (knownMoveIds.includes(moveId)) {
			continue;
		}
		knownMoveIds.push(moveId);
		const equipped = battleMoveIds.length < MAX_BATTLE_MOVES;
		if (equipped) {
			battleMoveIds.push(moveId);
		}
		learned.push({ moveId, equipped });
	}
	return { moveIds: battleMoveIds, knownMoveIds, learned };
}

// The trainer's choice of battle moves: one to four distinct moves it has learned.
export function isValidMoveChoice(knownMoveIds: number[], moveIds: number[]): boolean {
	return moveIds.length >= 1 &&
		moveIds.length <= MAX_BATTLE_MOVES &&
		new Set(moveIds).size === moveIds.length &&
		moveIds.every((id) => knownMoveIds.includes(id));
}

// Pokémon saved before moves were learned have none yet: they use the default set.
export function battleMoveIds(pokemon: MoveSet & { level: number }, levelUp: LevelUpMove[]): number[] {
	return pokemon.moveIds.length > 0 ? pokemon.moveIds : defaultMoveSet(levelUp, pokemon.level).moveIds;
}
