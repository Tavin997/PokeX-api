import { BattleEvent, Combatant, HeldItem, HeldItemKind, SideKey } from '../../../battles/domain/battle-engine';
import { MajorStatus, StageStat } from '../../../battles/domain/move-effects';

// What an item does in the game (Item.effect, from prisma/firered-items.json).
export type ItemEffect =
	| { kind: 'BALL'; bonus: number; guaranteed?: boolean }
	| { kind: 'HEAL_HP'; amount: number | 'FULL'; cures?: MajorStatus[]; confusion?: boolean }
	| { kind: 'REVIVE'; fraction: number }
	| { kind: 'CURE_STATUS'; cures: MajorStatus[]; confusion?: boolean }
	| { kind: 'RESTORE_PP'; amount: number | 'FULL'; allMoves: boolean }
	| { kind: 'STAT_BOOST'; stat: StageStat; stages: number }
	| { kind: 'RARE_CANDY'; levels: number }
	| { kind: 'EVOLUTION_STONE' }
	| { kind: 'TEACH_MOVE'; moveId: number; reusable: boolean }
	| { kind: 'HELD'; held: HeldItemKind; type?: string };

export type ItemEffectKind = ItemEffect['kind'];

const KINDS: ItemEffectKind[] = [
	'BALL',
	'HEAL_HP',
	'REVIVE',
	'CURE_STATUS',
	'RESTORE_PP',
	'STAT_BOOST',
	'RARE_CANDY',
	'EVOLUTION_STONE',
	'TEACH_MOVE',
	'HELD',
];

export function readItemEffect(value: unknown): ItemEffect | null {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return null;
	}
	const kind = (value as { kind?: unknown }).kind;
	return typeof kind === 'string' && (KINDS as string[]).includes(kind) ? value as ItemEffect : null;
}

// Remédios: HP, status and revives. They only matter in the campaign (outside it the party is
// always healthy).
export function isMedicine(effect: ItemEffect): boolean {
	return effect.kind === 'HEAL_HP' || effect.kind === 'REVIVE' || effect.kind === 'CURE_STATUS';
}

// PP and X items only exist inside a battle.
export function isBattleOnly(effect: ItemEffect): boolean {
	return effect.kind === 'RESTORE_PP' || effect.kind === 'STAT_BOOST';
}

export function toHeldItem(effect: ItemEffect | null): HeldItem | null {
	return effect?.kind === 'HELD' ? { held: effect.held, ...(effect.type ? { type: effect.type } : {}) } : null;
}

// A party Pokémon's condition out of battle.
export interface PokemonCare {
	currentHp: number;
	maxHp: number;
	status: MajorStatus | null;
}

// The condition after a remédio, or null when it would do nothing (the item is not spent).
export function applyMedicine(care: PokemonCare, effect: ItemEffect): PokemonCare | null {
	const fainted = care.currentHp <= 0;
	switch (effect.kind) {
		case 'HEAL_HP': {
			if (fainted) {
				return null;
			}
			const healed = effect.amount === 'FULL' ? care.maxHp : Math.min(care.maxHp, care.currentHp + effect.amount);
			const cured = care.status !== null && (effect.cures ?? []).includes(care.status);
			if (healed === care.currentHp && !cured) {
				return null;
			}
			return { ...care, currentHp: healed, status: cured ? null : care.status };
		}
		case 'REVIVE':
			return fainted
				? { ...care, currentHp: Math.max(1, Math.floor(care.maxHp * effect.fraction)), status: null }
				: null;
		case 'CURE_STATUS':
			return !fainted && care.status !== null && effect.cures.includes(care.status)
				? { ...care, status: null }
				: null;
		default:
			return null;
	}
}

// An item used on the Pokémon in battle (the trainer's turn): the combatant after it and what
// happened, or null when it would do nothing. `moveId` is the move an Ether/Max Ether restores.
export function applyBattleItem(
	combatant: Combatant,
	side: SideKey,
	effect: ItemEffect,
	moveId?: number,
): { combatant: Combatant; events: BattleEvent[] } | null {
	const next: Combatant = JSON.parse(JSON.stringify(combatant)) as Combatant;
	const events: BattleEvent[] = [];
	switch (effect.kind) {
		case 'HEAL_HP':
		case 'CURE_STATUS': {
			const care = applyMedicine({ currentHp: next.currentHp, maxHp: next.stats.hp, status: next.status }, effect);
			const confused = (next.volatile.confusionTurns ?? 0) > 0 && effect.confusion === true;
			if (!care && !confused) {
				return null;
			}
			if (care && care.currentHp > next.currentHp) {
				events.push({ type: 'HEAL', side, amount: care.currentHp - next.currentHp, currentHp: care.currentHp, source: 'ITEM' });
				next.currentHp = care.currentHp;
			}
			if (care && next.status !== null && care.status === null) {
				events.push({ type: 'STATUS_CURED', side, status: next.status });
				next.status = null;
				next.sleepTurns = 0;
				next.volatile.toxicCounter = undefined;
			}
			if (confused) {
				next.volatile.confusionTurns = undefined;
				events.push({ type: 'CONFUSION_ENDED', side });
			}
			return { combatant: next, events };
		}
		case 'RESTORE_PP': {
			const moves = next.volatile.transform?.moves ?? next.moves;
			const pp = next.volatile.transform?.pp ?? next.pp;
			const targets = effect.allMoves ? moves : moves.filter(({ id }) => id === moveId);
			for (const move of targets) {
				const max = move.pp ?? 1;
				const current = pp[String(move.id)] ?? 0;
				const restored = Math.min(max, effect.amount === 'FULL' ? max : current + effect.amount) - current;
				if (restored > 0) {
					pp[String(move.id)] = current + restored;
					events.push({ type: 'PP_RESTORED', side, moveId: move.id, amount: restored });
				}
			}
			return events.length > 0 ? { combatant: next, events } : null;
		}
		case 'STAT_BOOST': {
			const current = next.volatile.stages?.[effect.stat] ?? 0;
			const stage = Math.min(6, current + effect.stages);
			if (stage === current) {
				return null;
			}
			next.volatile.stages = { ...(next.volatile.stages ?? {}), [effect.stat]: stage };
			events.push({ type: 'STAT_CHANGE', side, stat: effect.stat, change: stage - current, stage });
			return { combatant: next, events };
		}
		default:
			return null;
	}
}
