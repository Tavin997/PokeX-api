import {
	BadRequestException,
	ConflictException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { OnlineMatchEndReason, Prisma, RoomStatus } from '@prisma/client';
import {
	activeMoves,
	canChooseMove,
	Combatant,
	createCombatant,
	lockedMoveId,
	moveEffectiveness,
	mustRecharge,
	resolveBattleTurn,
	SideKey,
	STRUGGLE,
} from '../../../battles/domain/battle-engine';
import { BattleMove, initialPp } from '../../../battles/domain/battle-rules';
import { readItemEffect, toHeldItem } from '../../../items/domain/entities/item-effect';
import {
	calculateStats,
	pokemonStats,
	readBaseStats,
	StatTable,
} from '../../../battles/domain/battle-stats';
import { MajorStatus, StageStat } from '../../../battles/domain/move-effects';
import { Matchup, readTypes, typeMatchup } from '../../../battles/domain/type-chart';
import { PokemonRepository } from '../../../pokemon/domain/repositories/pokemon.repository';
import {
	findActivePokemon,
	getOnlineBattleStatus,
	hasPokemonAbleToBattle,
	isOnlineBattle,
	needsPokemonSelection,
	OnlineBattle,
	OnlineBattleEvent,
	OnlineBattlePlayer,
	OnlineBattlePokemon,
	OnlineBattleStatus,
	OnlineBattleTurnLog,
} from '../../domain/entities/online-battle.entity';
import { calculateOnlineMatchExperience } from '../../domain/entities/match-rewards';
import {
	BattlePartyPokemon,
	OnlineMatchFinish,
	RoomRepository,
	RoomWithMembers,
} from '../../domain/repositories/room.repository';

const MAX_SAVE_ATTEMPTS = 3;

export interface OnlineBattleUpdate {
	roomCode: string;
	memberIds: string[];
	battle: OnlineBattle;
	// Set only by the action that ended the match by knockout.
	finish?: OnlineMatchFinish | null;
}

export interface RoomForfeitResult {
	roomCode: string;
	memberIds: string[];
	winnerUserId: string;
	forfeitedBy: string;
	winnerExperience: number;
	loserExperience: number;
	battle: OnlineBattle | null;
}

interface BattlePokemonView {
	userPokemonId: string;
	pokemonId: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	level: number;
	currentHp: number;
	maxHp: number;
	status: MajorStatus | null;
}

interface CombatStateView {
	stages: Partial<Record<StageStat, number>>;
	confused: boolean;
}

export interface OnlineBattleView {
	roomCode: string;
	status: OnlineBattleStatus;
	turn: number;
	winnerUserId: string | null;
	you: {
		userId: string;
		experienceGained: number | null;
		needsPokemonSelection: boolean;
		moveSubmitted: boolean;
		// Your active Pokémon's types against the opponent's active one (null while one is missing).
		matchup: Matchup | null;
		active: (BattlePokemonView & CombatStateView & {
			types: unknown;
			stats: StatTable;
			// Forced next move (two-turn moves, rampages) or a recharge turn: any move id is accepted.
			lockedMoveId: number | null;
			mustRecharge: boolean;
			// `effectiveness` against the opponent's active Pokémon (null for moves without damage).
			moves: Array<BattleMove & { ppRemaining: number; effectiveness: number | null }>;
		}) | null;
		team: BattlePokemonView[];
	};
	opponent: {
		userId: string;
		needsPokemonSelection: boolean;
		moveSubmitted: boolean;
		active: (BattlePokemonView & CombatStateView & { types: unknown }) | null;
		pokemonAbleToBattle: number;
		teamSize: number;
	};
	lastTurn: OnlineBattleTurnLog | null;
}

@Injectable()
export class OnlineBattleUseCase {
	constructor(
		private readonly roomRepository: RoomRepository,
		private readonly pokemonRepository: PokemonRepository,
	) {}

	async get(code: string, userId: string): Promise<OnlineBattleUpdate> {
		const room = await this.findMemberRoom(code, userId);
		if (room.battleData === null) {
			throw new NotFoundException('A batalha desta sala ainda não começou');
		}
		return this.toUpdate(room, this.parseBattle(room.battleData));
	}

	selectPokemon(code: string, userId: string, userPokemonId: string): Promise<OnlineBattleUpdate> {
		return this.mutate(code, userId, (battle) => {
			const player = this.getPlayer(battle, userId);
			if (!needsPokemonSelection(player)) {
				throw new BadRequestException('Seu Pokémon ativo ainda pode lutar');
			}
			const pokemon = player.team.find((member) => member.userPokemonId === userPokemonId);
			if (!pokemon) {
				throw new NotFoundException('Pokémon não encontrado na party');
			}
			if (pokemon.currentHp <= 0) {
				throw new BadRequestException('Esse Pokémon está sem HP e não pode lutar');
			}
			player.activeUserPokemonId = userPokemonId;
			player.pendingMoveId = null;
			// Stat changes, confusion and Leech Seed stay with the Pokémon that left; screens stay with the side.
			player.volatile = {};
		});
	}

	async chooseMove(code: string, userId: string, moveId: number): Promise<OnlineBattleUpdate> {
		const moveCatalog = await this.pokemonRepository.findMoveCatalog();
		return this.mutate(code, userId, (battle) => {
			if (battle.players.some(needsPokemonSelection)) {
				throw new BadRequestException('Aguarde os dois jogadores escolherem seus Pokémon');
			}
			const player = this.getPlayer(battle, userId);
			if (player.pendingMoveId !== null) {
				throw new BadRequestException('Você já escolheu o movimento deste turno');
			}
			const combatant = toCombatant(player, this.requireActive(player));
			if (!canChooseMove(combatant, moveId)) {
				throw new BadRequestException(activeMoves(combatant).some(({ id }) => id === moveId)
					? 'Esse movimento não possui PP restante'
					: 'Esse movimento não pertence ao Pokémon ativo');
			}
			player.pendingMoveId = moveId;

			if (battle.players.every((member) => member.pendingMoveId !== null)) {
				this.resolvePendingTurn(battle, moveCatalog);
			}
		});
	}

	// Giving up works before the first Pokémon is chosen, so it never needs the parties.
	async forfeit(code: string, userId: string): Promise<RoomForfeitResult> {
		for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt += 1) {
			const room = await this.findMemberRoom(code, userId);
			if (room.status === RoomStatus.FINISHED) {
				throw new BadRequestException('A batalha desta sala já terminou');
			}
			const opponent = room.members.find((member) => member.userId !== userId);
			if (room.status !== RoomStatus.IN_PROGRESS || !opponent) {
				throw new BadRequestException('Não há partida em andamento para desistir');
			}

			const battle = room.battleData === null ? null : this.parseBattle(room.battleData);
			const finish = this.toMatchFinish(
				opponent.userId,
				userId,
				'FORFEIT',
				battle ? battle.turn - 1 : 0,
			);
			if (battle) {
				battle.winnerUserId = opponent.userId;
				battle.experienceAwarded = this.toExperienceAwarded(finish);
				for (const player of battle.players) {
					player.pendingMoveId = null;
				}
			}
			const saved = await this.roomRepository.saveBattle(
				room.id,
				room.battleVersion,
				battle ? (JSON.parse(JSON.stringify(battle)) as Prisma.InputJsonValue) : null,
				finish,
			);
			if (saved) {
				return {
					roomCode: room.code,
					memberIds: room.members.map((member) => member.userId),
					winnerUserId: opponent.userId,
					forfeitedBy: userId,
					winnerExperience: finish.winnerExperience,
					loserExperience: finish.loserExperience,
					battle,
				};
			}
		}
		throw new ConflictException('A batalha foi atualizada em outra requisição');
	}

	private resolvePendingTurn(battle: OnlineBattle, moveCatalog: BattleMove[]): void {
		const [playerA, playerB] = battle.players;
		const activeA = this.requireActive(playerA);
		const activeB = this.requireActive(playerB);
		const result = resolveBattleTurn(
			{ combatant: toCombatant(playerA, activeA), moveId: playerA.pendingMoveId },
			{ combatant: toCombatant(playerB, activeB), moveId: playerB.pendingMoveId },
			{ moveCatalog },
		);
		applyCombatant(playerA, activeA, result.A);
		applyCombatant(playerB, activeB, result.B);

		const players: Record<SideKey, OnlineBattlePlayer> = { A: playerA, B: playerB };
		const actives: Record<SideKey, OnlineBattlePokemon> = { A: activeA, B: activeB };
		battle.lastTurn = {
			turn: battle.turn,
			firstUserId: players[result.firstSide].userId,
			actions: result.actions.map((action) => ({
				userId: players[action.side].userId,
				userPokemonId: actives[action.side].userPokemonId,
				move: { id: action.moveId, name: action.moveName },
				damage: action.damage,
				targetCurrentHp: actives[action.side === 'A' ? 'B' : 'A'].currentHp,
			})),
			events: result.events.map((event) => {
				if (!('side' in event)) {
					return event;
				}
				const { side, ...rest } = event;
				return { ...rest, userId: players[side].userId } as OnlineBattleEvent;
			}),
		};
		battle.turn += 1;
		playerA.pendingMoveId = null;
		playerB.pendingMoveId = null;

		const outA = !hasPokemonAbleToBattle(playerA);
		const outB = !hasPokemonAbleToBattle(playerB);
		if (outA && outB) {
			// Both ran out in the same turn: whoever fainted first loses (Explosion's user faints first).
			battle.winnerUserId = result.faintOrder[0] === 'A' ? playerB.userId : playerA.userId;
		} else if (outA) {
			battle.winnerUserId = playerB.userId;
		} else if (outB) {
			battle.winnerUserId = playerA.userId;
		}
	}

	private async mutate(
		code: string,
		userId: string,
		change: (battle: OnlineBattle) => void,
	): Promise<OnlineBattleUpdate> {
		for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt += 1) {
			const room = await this.findMemberRoom(code, userId);
			if (room.status === RoomStatus.FINISHED) {
				throw new BadRequestException('A batalha desta sala já terminou');
			}
			if (room.status !== RoomStatus.IN_PROGRESS || room.members.length < 2) {
				throw new BadRequestException('Aguarde o segundo jogador entrar na sala');
			}

			const battle = room.battleData === null
				? await this.createBattle(room)
				: this.parseBattle(room.battleData);
			change(battle);

			let finish: OnlineMatchFinish | null = null;
			if (battle.winnerUserId !== null) {
				const loser = battle.players.find((player) => player.userId !== battle.winnerUserId);
				if (!loser) {
					throw new InternalServerErrorException('O perdedor da batalha online não foi encontrado');
				}
				finish = this.toMatchFinish(battle.winnerUserId, loser.userId, 'KNOCKOUT', battle.turn - 1);
				battle.experienceAwarded = this.toExperienceAwarded(finish);
			}
			const saved = await this.roomRepository.saveBattle(
				room.id,
				room.battleVersion,
				JSON.parse(JSON.stringify(battle)) as Prisma.InputJsonValue,
				finish,
			);
			if (saved) {
				return { ...this.toUpdate(room, battle), finish };
			}
		}
		throw new ConflictException('A batalha foi atualizada em outra requisição');
	}

	private toMatchFinish(
		winnerId: string,
		loserId: string,
		endReason: OnlineMatchEndReason,
		turns: number,
	): OnlineMatchFinish {
		const experience = calculateOnlineMatchExperience(endReason, turns);
		return {
			winnerId,
			loserId,
			endReason,
			turns,
			winnerExperience: experience.winner,
			loserExperience: experience.loser,
		};
	}

	private toExperienceAwarded(finish: OnlineMatchFinish): Record<string, number> {
		return {
			[finish.winnerId]: finish.winnerExperience,
			[finish.loserId]: finish.loserExperience,
		};
	}

	private async createBattle(room: RoomWithMembers): Promise<OnlineBattle> {
		const [host, guest] = await Promise.all(
			room.members.map(async ({ userId }): Promise<OnlineBattlePlayer> => {
				const party = await this.roomRepository.findBattleParty(userId);
				if (party.length === 0) {
					throw new BadRequestException('Os dois jogadores precisam ter Pokémon na party');
				}
				const team = party.map((member) => this.toBattlePokemon(member));
				return {
					userId,
					activeUserPokemonId: null,
					pendingMoveId: null,
					team,
				};
			}),
		);
		return {
			turn: 1,
			players: [host, guest],
			winnerUserId: null,
			lastTurn: null,
		};
	}

	// Online battles start every party Pokémon at full HP and never change the stored HP.
	private toBattlePokemon(member: BattlePartyPokemon): OnlineBattlePokemon {
		const moves = member.battleMoves;
		if (moves.length === 0) {
			throw new InternalServerErrorException(`Pokémon ${member.pokemon.name} não possui golpes para a batalha`);
		}
		const stats = pokemonStats(member.pokemon.stats, member.level);
		const maxHp = stats.hp;
		return {
			userPokemonId: member.id,
			pokemonId: member.pokemonId,
			name: member.pokemon.name,
			frontSpriteUrl: member.pokemon.frontSpriteUrl,
			backSpriteUrl: member.pokemon.backSpriteUrl,
			level: member.level,
			maxHp,
			currentHp: maxHp,
			stats,
			types: member.pokemon.types,
			moves,
			movePp: initialPp(moves),
			status: null,
			sleepTurns: 0,
			heldItem: toHeldItem(member.heldItem ? readItemEffect(member.heldItem.effect) : null),
		};
	}

	private async findMemberRoom(code: string, userId: string): Promise<RoomWithMembers> {
		const room = await this.roomRepository.findByCode(code);
		if (!room || !room.members.some((member) => member.userId === userId)) {
			throw new NotFoundException('Sala não encontrada');
		}
		return room;
	}

	private parseBattle(value: Prisma.JsonValue): OnlineBattle {
		if (!isOnlineBattle(value)) {
			throw new InternalServerErrorException('O estado salvo da batalha online é inválido');
		}
		// Matches saved before battle attributes held the species' base stats: use the level formula.
		for (const player of value.players) {
			for (const pokemon of player.team) {
				if (Array.isArray(pokemon.stats)) {
					pokemon.stats = calculateStats(readBaseStats(pokemon.stats), pokemon.level);
				}
			}
		}
		return value;
	}

	private getPlayer(battle: OnlineBattle, userId: string): OnlineBattlePlayer {
		const player = battle.players.find((member) => member.userId === userId);
		if (!player) {
			throw new NotFoundException('Jogador não encontrado nesta batalha');
		}
		return player;
	}

	private requireActive(player: OnlineBattlePlayer): OnlineBattlePokemon {
		const active = findActivePokemon(player);
		if (!active) {
			throw new BadRequestException('Escolha um Pokémon antes de lutar');
		}
		return active;
	}

	private toUpdate(room: RoomWithMembers, battle: OnlineBattle): OnlineBattleUpdate {
		return {
			roomCode: room.code,
			memberIds: room.members.map(({ userId }) => userId),
			battle,
		};
	}
}

export function toOnlineBattleView(update: OnlineBattleUpdate, userId: string): OnlineBattleView {
	const { battle } = update;
	const you = battle.players.find((player) => player.userId === userId);
	const opponent = battle.players.find((player) => player.userId !== userId);
	if (!you || !opponent) {
		throw new NotFoundException('Jogador não encontrado nesta batalha');
	}
	const yourActive = findActivePokemon(you);
	const opponentActive = findActivePokemon(opponent);
	const yourCombatant = yourActive ? toCombatant(you, yourActive) : null;
	const opponentCombatant = opponentActive ? toCombatant(opponent, opponentActive) : null;
	const opponentTypes = opponentCombatant ? combatantTypes(opponentCombatant) : [];
	const yourMoves = yourCombatant
		? activeMoves(yourCombatant).map((move) => ({
			...move,
			ppRemaining: (yourCombatant.volatile.transform?.pp ?? yourCombatant.pp)[String(move.id)] ?? 0,
			effectiveness: opponentCombatant ? moveEffectiveness(move, opponentTypes) : null,
		}))
		: [];

	return {
		roomCode: update.roomCode,
		status: getOnlineBattleStatus(battle),
		turn: battle.turn,
		winnerUserId: battle.winnerUserId,
		you: {
			userId: you.userId,
			experienceGained: battle.experienceAwarded?.[you.userId] ?? null,
			needsPokemonSelection: needsPokemonSelection(you),
			moveSubmitted: you.pendingMoveId !== null,
			matchup: yourCombatant && opponentCombatant
				? typeMatchup(combatantTypes(yourCombatant), opponentTypes)
				: null,
			active: yourActive && yourCombatant
				? {
					...toPokemonView(yourActive),
					...toCombatStateView(yourCombatant),
					types: yourCombatant.volatile.transform?.types ?? yourActive.types,
					stats: yourCombatant.stats,
					lockedMoveId: lockedMoveId(yourCombatant),
					mustRecharge: mustRecharge(yourCombatant),
					// With no PP left anywhere, Struggle is the only option.
					moves: yourMoves.length > 0 && yourMoves.every(({ ppRemaining }) => ppRemaining <= 0)
						? [...yourMoves, { ...STRUGGLE, ppRemaining: 1, effectiveness: 1 }]
						: yourMoves,
				}
				: null,
			team: you.team.map(toPokemonView),
		},
		opponent: {
			userId: opponent.userId,
			needsPokemonSelection: needsPokemonSelection(opponent),
			moveSubmitted: opponent.pendingMoveId !== null,
			active: opponentActive && opponentCombatant
				? { ...toPokemonView(opponentActive), ...toCombatStateView(opponentCombatant), types: opponentTypes }
				: null,
			pokemonAbleToBattle: opponent.team.filter(({ currentHp }) => currentHp > 0).length,
			teamSize: opponent.team.length,
		},
		lastTurn: battle.lastTurn,
	};
}

function toPokemonView(pokemon: OnlineBattlePokemon): BattlePokemonView {
	return {
		userPokemonId: pokemon.userPokemonId,
		pokemonId: pokemon.pokemonId,
		name: pokemon.name,
		frontSpriteUrl: pokemon.frontSpriteUrl,
		backSpriteUrl: pokemon.backSpriteUrl,
		level: pokemon.level,
		currentHp: pokemon.currentHp,
		maxHp: pokemon.maxHp,
		status: pokemon.status ?? null,
	};
}

function toCombatStateView(combatant: Combatant): CombatStateView {
	return {
		stages: combatant.volatile.stages ?? {},
		confused: (combatant.volatile.confusionTurns ?? 0) > 0,
	};
}

function combatantTypes(combatant: Combatant): string[] {
	return combatant.volatile.transform?.types ?? combatant.types;
}

function toCombatant(player: OnlineBattlePlayer, pokemon: OnlineBattlePokemon): Combatant {
	return createCombatant({
		name: pokemon.name,
		level: pokemon.level,
		types: readTypes(pokemon.types),
		stats: pokemon.stats as StatTable,
		currentHp: pokemon.currentHp,
		moves: pokemon.moves,
		pp: { ...pokemon.movePp },
		status: pokemon.status ?? null,
		sleepTurns: pokemon.sleepTurns ?? 0,
		volatile: player.volatile ?? {},
		side: player.side ?? {},
		heldItem: pokemon.heldItem ?? null,
	});
}

// A fainted Pokémon loses its status, and its stat changes leave with it.
function applyCombatant(player: OnlineBattlePlayer, pokemon: OnlineBattlePokemon, combatant: Combatant): void {
	const fainted = combatant.currentHp <= 0;
	pokemon.currentHp = combatant.currentHp;
	pokemon.movePp = combatant.pp;
	pokemon.status = fainted ? null : combatant.status;
	pokemon.sleepTurns = fainted ? 0 : combatant.sleepTurns;
	player.volatile = fainted ? {} : combatant.volatile;
	player.side = combatant.side;
}
