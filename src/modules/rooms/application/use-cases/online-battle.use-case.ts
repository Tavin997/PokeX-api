import {
	BadRequestException,
	ConflictException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { OnlineMatchEndReason, Prisma, RoomStatus } from '@prisma/client';
import {
	BATTLE_MOVE_COUNT,
	BattleMove,
	initialPp,
	resolveTurn,
	toBattleMoves,
} from '../../../battles/domain/battle-rules';
import {
	PokemonBattleEncounter,
	PokemonEvolutionPokemon,
	PokemonRepository,
} from '../../../pokemon/domain/repositories/pokemon.repository';
import { calculateMaxHp } from '../../../users/domain/entities/pokemon-health';
import {
	canEvolve,
	findActivePokemon,
	getOnlineBattleStatus,
	hasPokemonAbleToBattle,
	isOnlineBattle,
	needsPokemonSelection,
	OnlineBattle,
	OnlineBattleEvolution,
	OnlineBattlePlayer,
	OnlineBattlePokemon,
	OnlineBattleStatus,
	OnlineBattleTurnLog,
	OnlineEvolutionOption,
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
	basePokemonId: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	level: number;
	currentHp: number;
	maxHp: number;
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
		canEvolve: boolean;
		active: (BattlePokemonView & {
			types: unknown;
			stats: unknown;
			moves: Array<BattleMove & { ppRemaining: number }>;
			evolutionOptions: OnlineEvolutionOption[];
		}) | null;
		team: BattlePokemonView[];
	};
	opponent: {
		userId: string;
		needsPokemonSelection: boolean;
		moveSubmitted: boolean;
		active: (BattlePokemonView & { types: unknown }) | null;
		pokemonAbleToBattle: number;
		teamSize: number;
	};
	lastTurn: OnlineBattleTurnLog | null;
	lastEvolution: OnlineBattleEvolution | null;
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
		});
	}

	chooseMove(code: string, userId: string, moveId: number): Promise<OnlineBattleUpdate> {
		return this.mutate(code, userId, (battle) => {
			if (battle.players.some(needsPokemonSelection)) {
				throw new BadRequestException('Aguarde os dois jogadores escolherem seus Pokémon');
			}
			const player = this.getPlayer(battle, userId);
			if (player.pendingMoveId !== null) {
				throw new BadRequestException('Você já escolheu o movimento deste turno');
			}
			const active = this.requireActive(player);
			if (!active.moves.some((move) => move.id === moveId)) {
				throw new BadRequestException('Esse movimento não pertence ao Pokémon ativo');
			}
			if ((active.movePp[String(moveId)] ?? 0) <= 0) {
				throw new BadRequestException('Esse movimento não possui PP restante');
			}
			player.pendingMoveId = moveId;

			if (battle.players.every((member) => member.pendingMoveId !== null)) {
				this.resolvePendingTurn(battle);
			}
		});
	}

	// Same rules as the campaign: a free action before the move, one stage per turn, full HP,
	// the next stage's stats, types and moves at the base level, only while the match lasts.
	async evolve(code: string, userId: string, targetPokemonId: number): Promise<OnlineBattleUpdate> {
		const room = await this.findMemberRoom(code, userId);
		if (room.battleData === null) {
			throw new BadRequestException('Escolha um Pokémon antes de evoluir');
		}
		const current = this.requireActive(this.getPlayer(this.parseBattle(room.battleData), userId));
		const fromPokemonId = current.pokemonId;
		const owned = await this.pokemonRepository.findOwnedEvolutions(userId, fromPokemonId);
		if (!owned.some(({ id }) => id === targetPokemonId)) {
			throw new BadRequestException(
				'Esse Pokémon não pode evoluir para a espécie escolhida; tenha a evolução na coleção',
			);
		}
		const species = await this.pokemonRepository.findBattleEncounterById(targetPokemonId);
		if (!species) {
			throw new InternalServerErrorException('Os dados da evolução não foram encontrados');
		}
		this.requireSixMoves(species);
		const nextOptions = await this.pokemonRepository.findOwnedEvolutions(userId, targetPokemonId);

		return this.mutate(code, userId, (battle) => {
			const player = this.getPlayer(battle, userId);
			const active = this.requireActive(player);
			if (active.currentHp <= 0) {
				throw new BadRequestException('Seu Pokémon ativo está sem HP e não pode evoluir');
			}
			if (player.pendingMoveId !== null) {
				throw new BadRequestException('Evolua antes de escolher o movimento do turno');
			}
			if (player.lastEvolutionTurn === battle.turn) {
				throw new BadRequestException('O Pokémon só pode evoluir um estágio por turno');
			}
			if (active.pokemonId !== fromPokemonId) {
				throw new ConflictException('A batalha foi atualizada em outra requisição');
			}

			const moves = toBattleMoves(species);
			const maxHp = calculateMaxHp(species.stats, active.level);
			Object.assign(active, {
				basePokemonId: active.basePokemonId ?? active.pokemonId,
				pokemonId: species.id,
				name: species.name,
				frontSpriteUrl: species.frontSpriteUrl,
				backSpriteUrl: species.backSpriteUrl,
				stats: species.stats,
				types: species.types,
				moves,
				movePp: initialPp(moves),
				maxHp,
				currentHp: maxHp,
				evolutionOptions: this.toEvolutionOptions(nextOptions),
			});
			player.lastEvolutionTurn = battle.turn;
			battle.lastEvolution = {
				turn: battle.turn,
				userId,
				userPokemonId: active.userPokemonId,
				fromPokemonId,
				toPokemonId: species.id,
			};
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

	private resolvePendingTurn(battle: OnlineBattle): void {
		const [playerA, playerB] = battle.players;
		const activeA = this.requireActive(playerA);
		const activeB = this.requireActive(playerB);
		const moveA = this.requireMove(activeA, playerA.pendingMoveId);
		const moveB = this.requireMove(activeB, playerB.pendingMoveId);

		const resolution = resolveTurn(
			{ combatant: activeA, currentHp: activeA.currentHp, move: moveA },
			{ combatant: activeB, currentHp: activeB.currentHp, move: moveB },
		);
		activeA.currentHp = resolution.sideA.currentHp;
		activeB.currentHp = resolution.sideB.currentHp;
		activeA.movePp[String(moveA.id)] -= 1;
		activeB.movePp[String(moveB.id)] -= 1;

		const actionA = {
			userId: playerA.userId,
			userPokemonId: activeA.userPokemonId,
			move: { id: moveA.id, name: moveA.name },
			damage: resolution.sideA.damageDealt,
			targetCurrentHp: activeB.currentHp,
		};
		const actionB = {
			userId: playerB.userId,
			userPokemonId: activeB.userPokemonId,
			move: { id: moveB.id, name: moveB.name },
			damage: resolution.sideB.damageDealt,
			targetCurrentHp: activeA.currentHp,
		};
		// A Pokémon knocked out by the first attack never acts, but its PP is spent as in the campaign.
		const [first, second] = resolution.firstSide === 'A'
			? [actionA, actionB]
			: [actionB, actionA];
		const secondActorHp = resolution.firstSide === 'A' ? activeB.currentHp : activeA.currentHp;
		battle.lastTurn = {
			turn: battle.turn,
			firstUserId: first.userId,
			actions: secondActorHp > 0 ? [first, second] : [first],
		};
		battle.turn += 1;
		playerA.pendingMoveId = null;
		playerB.pendingMoveId = null;

		if (!hasPokemonAbleToBattle(playerA)) {
			battle.winnerUserId = playerB.userId;
		} else if (!hasPokemonAbleToBattle(playerB)) {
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
				const team = await Promise.all(party.map(async (member) => this.toBattlePokemon(
					member,
					await this.pokemonRepository.findOwnedEvolutions(userId, member.pokemonId),
				)));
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
			lastEvolution: null,
		};
	}

	// Online battles start every party Pokémon at full HP and never change the stored HP.
	private toBattlePokemon(
		member: BattlePartyPokemon,
		evolutions: PokemonEvolutionPokemon[],
	): OnlineBattlePokemon {
		this.requireSixMoves(member.pokemon);
		const moves = toBattleMoves(member.pokemon);
		const maxHp = calculateMaxHp(member.pokemon.stats, member.level);
		return {
			userPokemonId: member.id,
			pokemonId: member.pokemonId,
			basePokemonId: member.pokemonId,
			name: member.pokemon.name,
			frontSpriteUrl: member.pokemon.frontSpriteUrl,
			backSpriteUrl: member.pokemon.backSpriteUrl,
			level: member.level,
			maxHp,
			currentHp: maxHp,
			stats: member.pokemon.stats,
			types: member.pokemon.types,
			moves,
			movePp: initialPp(moves),
			evolutionOptions: this.toEvolutionOptions(evolutions),
		};
	}

	private toEvolutionOptions(evolutions: PokemonEvolutionPokemon[]): OnlineEvolutionOption[] {
		return evolutions.map(({ id, name }) => ({ pokemonId: id, name }));
	}

	private requireSixMoves(pokemon: Pick<PokemonBattleEncounter, 'name' | 'moves'>): void {
		if (pokemon.moves.length !== BATTLE_MOVE_COUNT) {
			throw new InternalServerErrorException(
				`Pokémon ${pokemon.name} não possui os seis movimentos necessários para a batalha`,
			);
		}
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

	private requireMove(pokemon: OnlineBattlePokemon, moveId: number | null): BattleMove {
		const move = pokemon.moves.find(({ id }) => id === moveId);
		if (!move) {
			throw new InternalServerErrorException('O movimento escolhido não pertence ao Pokémon ativo');
		}
		return move;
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
			canEvolve: canEvolve(battle, you),
			active: yourActive
				? {
					...toPokemonView(yourActive),
					types: yourActive.types,
					stats: yourActive.stats,
					moves: yourActive.moves.map((move) => ({
						...move,
						ppRemaining: yourActive.movePp[String(move.id)] ?? 0,
					})),
					evolutionOptions: yourActive.evolutionOptions ?? [],
				}
				: null,
			team: you.team.map(toPokemonView),
		},
		opponent: {
			userId: opponent.userId,
			needsPokemonSelection: needsPokemonSelection(opponent),
			moveSubmitted: opponent.pendingMoveId !== null,
			active: opponentActive
				? { ...toPokemonView(opponentActive), types: opponentActive.types }
				: null,
			pokemonAbleToBattle: opponent.team.filter(({ currentHp }) => currentHp > 0).length,
			teamSize: opponent.team.length,
		},
		lastTurn: battle.lastTurn,
		lastEvolution: battle.lastEvolution ?? null,
	};
}

function toPokemonView(pokemon: OnlineBattlePokemon): BattlePokemonView {
	return {
		userPokemonId: pokemon.userPokemonId,
		pokemonId: pokemon.pokemonId,
		basePokemonId: pokemon.basePokemonId ?? pokemon.pokemonId,
		name: pokemon.name,
		frontSpriteUrl: pokemon.frontSpriteUrl,
		backSpriteUrl: pokemon.backSpriteUrl,
		level: pokemon.level,
		currentHp: pokemon.currentHp,
		maxHp: pokemon.maxHp,
	};
}
