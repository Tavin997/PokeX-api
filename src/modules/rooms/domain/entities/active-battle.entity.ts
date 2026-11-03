import { SideConditions, VolatileState } from '../../../battles/domain/battle-engine';
import { MajorStatus } from '../../../battles/domain/move-effects';

export type BattleStatus = 'ACTIVE' | 'PLAYER_FAINTED';

export interface ActiveBattle {
	status: BattleStatus;
	turn: number;
	playerUserPokemonId: string;
	enemyPokemonId: number;
	enemyLevel: number;
	enemyCurrentHp: number;
	enemyMaxHp: number;
	playerMovePp: Record<string, number>;
	enemyMovePp: Record<string, number>;
	participatingPokemonIds?: string[];
	experienceMultiplier?: number;
	// Turn of the last evolution: only one stage per turn.
	lastEvolutionTurn?: number;
	// The player's sleep/poison/... lives on the Pokémon (it outlasts the battle); the wild one's lives here.
	enemyStatus?: MajorStatus | null;
	enemySleepTurns?: number;
	// Stat changes, confusion, Leech Seed... reset when the player's Pokémon is switched.
	playerVolatile?: VolatileState;
	enemyVolatile?: VolatileState;
	playerSide?: SideConditions;
	enemySide?: SideConditions;
}

export function isActiveBattle(value: unknown): value is ActiveBattle {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return false;
	}
	const battle = value as Record<string, unknown>;
	return (
		(battle.status === 'ACTIVE' || battle.status === 'PLAYER_FAINTED') &&
		typeof battle.turn === 'number' &&
		typeof battle.playerUserPokemonId === 'string' &&
		typeof battle.enemyPokemonId === 'number' &&
		typeof battle.enemyLevel === 'number' &&
		typeof battle.enemyCurrentHp === 'number' &&
		typeof battle.enemyMaxHp === 'number' &&
		(battle.participatingPokemonIds === undefined ||
			(Array.isArray(battle.participatingPokemonIds) &&
				battle.participatingPokemonIds.every((id) => typeof id === 'string'))) &&
		(battle.experienceMultiplier === undefined ||
			(typeof battle.experienceMultiplier === 'number' && battle.experienceMultiplier > 0)) &&
		(battle.lastEvolutionTurn === undefined || typeof battle.lastEvolutionTurn === 'number') &&
		['playerVolatile', 'enemyVolatile', 'playerSide', 'enemySide'].every((key) => isOptionalObject(battle[key])) &&
		isPpRecord(battle.playerMovePp) &&
		isPpRecord(battle.enemyMovePp)
	);
}

function isPpRecord(value: unknown): value is Record<string, number> {
	return (
		typeof value === 'object' &&
		value !== null &&
		!Array.isArray(value) &&
		Object.values(value).every((pp) => typeof pp === 'number' && pp >= 0)
	);
}

function isOptionalObject(value: unknown): boolean {
	return value === undefined || (typeof value === 'object' && value !== null && !Array.isArray(value));
}
