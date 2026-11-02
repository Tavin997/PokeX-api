import { BattleMove } from '../../../battles/domain/battle-rules';

export type OnlineBattleStatus = 'SELECTING' | 'ACTIVE' | 'FINISHED';

export interface OnlineBattlePokemon {
	userPokemonId: string;
	pokemonId: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	level: number;
	maxHp: number;
	currentHp: number;
	stats: unknown;
	types: unknown;
	moves: BattleMove[];
	movePp: Record<string, number>;
}

export interface OnlineBattlePlayer {
	userId: string;
	activeUserPokemonId: string | null;
	pendingMoveId: number | null;
	team: OnlineBattlePokemon[];
}

export interface OnlineBattleAction {
	userId: string;
	userPokemonId: string;
	move: { id: number; name: string };
	damage: number;
	targetCurrentHp: number;
}

export interface OnlineBattleTurnLog {
	turn: number;
	firstUserId: string;
	actions: OnlineBattleAction[];
}

export interface OnlineBattle {
	turn: number;
	players: [OnlineBattlePlayer, OnlineBattlePlayer];
	winnerUserId: string | null;
	lastTurn: OnlineBattleTurnLog | null;
	experienceAwarded?: Record<string, number>;
}

export function findActivePokemon(player: OnlineBattlePlayer): OnlineBattlePokemon | null {
	return player.team.find(({ userPokemonId }) => userPokemonId === player.activeUserPokemonId) ?? null;
}

export function needsPokemonSelection(player: OnlineBattlePlayer): boolean {
	const active = findActivePokemon(player);
	return active === null || active.currentHp <= 0;
}

export function hasPokemonAbleToBattle(player: OnlineBattlePlayer): boolean {
	return player.team.some(({ currentHp }) => currentHp > 0);
}

export function getOnlineBattleStatus(battle: OnlineBattle): OnlineBattleStatus {
	if (battle.winnerUserId !== null) {
		return 'FINISHED';
	}
	return battle.players.some(needsPokemonSelection) ? 'SELECTING' : 'ACTIVE';
}

export function isOnlineBattle(value: unknown): value is OnlineBattle {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return false;
	}
	const battle = value as Record<string, unknown>;
	return (
		typeof battle.turn === 'number' &&
		(battle.winnerUserId === null || typeof battle.winnerUserId === 'string') &&
		Array.isArray(battle.players) &&
		battle.players.length === 2 &&
		battle.players.every(isOnlineBattlePlayer)
	);
}

function isOnlineBattlePlayer(value: unknown): value is OnlineBattlePlayer {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return false;
	}
	const player = value as Record<string, unknown>;
	return (
		typeof player.userId === 'string' &&
		(player.activeUserPokemonId === null || typeof player.activeUserPokemonId === 'string') &&
		(player.pendingMoveId === null || typeof player.pendingMoveId === 'number') &&
		Array.isArray(player.team) &&
		player.team.every((pokemon) =>
			typeof pokemon === 'object' &&
			pokemon !== null &&
			typeof pokemon.userPokemonId === 'string' &&
			typeof pokemon.currentHp === 'number' &&
			typeof pokemon.maxHp === 'number' &&
			Array.isArray(pokemon.moves) &&
			typeof pokemon.movePp === 'object' &&
			pokemon.movePp !== null,
		)
	);
}
