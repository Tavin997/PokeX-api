import {
	BadRequestException,
	ConflictException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { PokemonBattleEncounter, PokemonRepository } from '../../../pokemon/domain/repositories/pokemon.repository';
import { calculateMaxHp } from '../../../users/domain/entities/pokemon-health';
import { UserPokemonWithPokemon } from '../../../users/domain/repositories/users.repository';
import { calculateBattleExperience } from '../../../users/domain/entities/pokemon-experience';
import {
	ActiveBattle,
	BattleStatus,
	isActiveBattle,
} from '../../domain/entities/active-battle.entity';
import { isRoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import {
	BattleCaptureResolution,
	UserMapRepository,
} from '../../domain/repositories/user-map.repository';

interface BattleMove {
	id: number;
	name: string;
	power: number | null;
	accuracy: number | null;
	pp: number | null;
	type: string;
	damageClass: string;
}

export interface BattleStateResponse {
	status: BattleStatus;
	turn: number;
	player: {
		userPokemonId: string;
		level: number;
		currentHp: number;
		maxHp: number;
		pokemon: UserPokemonWithPokemon['pokemon'];
		moves: Array<BattleMove & { ppRemaining: number }>;
	};
	enemy: {
		id: number;
		level: number;
		currentHp: number;
		maxHp: number;
		pokemon: {
			id: number;
			name: string;
			frontSpriteUrl: string | null;
			backSpriteUrl: string | null;
			types: unknown;
			stats: unknown;
		} | null;
		moves: Array<BattleMove & { ppRemaining: number }>;
	};
}

export interface BattleTurnResponse {
	outcome: 'ACTIVE' | 'PLAYER_FAINTED' | 'VICTORY' | 'DEFEAT';
	experienceAwarded: Array<{ userPokemonId: string; amount: number }>;
	captureAvailable: boolean;
	capturePokemonId: number | null;
	turn: number;
	player: {
		userPokemonId: string;
		currentHp: number;
		maxHp: number;
		damage: number;
	};
	enemy: {
		id: number;
		currentHp: number;
		maxHp: number;
		damage: number;
	};
	playerMove: { id: number; name: string };
	enemyMove: { id: number; name: string } | null;
	nextTurn: number | null;
}

export interface BattleCaptureResponse {
	outcome: 'CAPTURED' | 'FAILED';
	item: 'POKE_BALL';
	chance: 30;
	pokemon: { userPokemonId: string; pokemonId: number; level: number } | null;
	alreadyOwned: boolean;
}

@Injectable()
export class RoguelikeBattleUseCase {
	constructor(
		private readonly userMapRepository: UserMapRepository,
		private readonly pokemonRepository: PokemonRepository,
	) {}

	async start(userId: string, userPokemonId: string): Promise<BattleStateResponse> {
		const progress = await this.userMapRepository.findByUserId(userId);
		if (!progress || !isRoguelikeMap(progress.mapData) || progress.currentNodeId === null) {
			throw new NotFoundException('A campanha ou encontro não foi iniciado');
		}
		if (progress.activeEncounterPokemonId === null) {
			throw new BadRequestException('Não há encontro ativo para iniciar uma batalha');
		}

		const node = progress.mapData.floors
			.flatMap((floor) => floor.nodes)
			.find(({ id }) => id === progress.currentNodeId);
		if (!node || (node.type !== 'BATTLE' && node.type !== 'BOSS')) {
			throw new BadRequestException('A casa atual não possui batalha');
		}

		const player = await this.getPartyPokemon(userId, userPokemonId);
		const playerData = await this.getSpecies(player.pokemonId);
		this.requireSixMoves(playerData);

		const savedBattle = progress.activeBattleData;
		let existingBattle: ActiveBattle | null = null;
		if (savedBattle !== null) {
			if (!isActiveBattle(savedBattle)) {
				throw new InternalServerErrorException('O estado salvo da batalha é inválido');
			}
			existingBattle = savedBattle;
		}
		let battle: ActiveBattle;
		const playerMaxHp = calculateMaxHp(player.pokemon.stats, player.level);
		const playerCurrentHp = Math.min(player.currentHp ?? playerMaxHp, playerMaxHp);
		if (playerCurrentHp <= 0) {
			throw new BadRequestException('Esse Pokémon está sem HP e não pode lutar');
		}

		if (existingBattle !== null) {
			if (existingBattle.status === 'ACTIVE') {
				if (existingBattle.playerUserPokemonId !== userPokemonId) {
					throw new ConflictException('Já existe uma batalha ativa com outro Pokémon');
				}
				const enemyData = await this.getSpecies(existingBattle.enemyPokemonId);
				return this.toBattleResponse(existingBattle, player, playerData, enemyData);
			}

			battle = {
				...existingBattle,
				status: 'ACTIVE',
				playerUserPokemonId: userPokemonId,
				playerMovePp: this.initialPp(playerData),
				participatingPokemonIds: [...new Set([
					...(existingBattle.participatingPokemonIds ?? [existingBattle.playerUserPokemonId]),
					userPokemonId,
				])],
				experienceMultiplier: existingBattle.experienceMultiplier ?? (node.type === 'BOSS' ? 1.5 : 1),
			};
			const updated = await this.userMapRepository.updateBattle(
				userId,
				existingBattle.turn,
				this.toJson(battle),
				userPokemonId,
				playerCurrentHp,
			);
			if (!updated) {
				throw new ConflictException('A batalha foi atualizada em outra requisição');
			}
		} else {
			const enemyData = await this.getSpecies(progress.activeEncounterPokemonId);
			this.requireSixMoves(enemyData);
			const floor = progress.mapData.floors.find((item) =>
				item.nodes.some(({ id }) => id === node.id),
			);
			const enemyLevel = floor?.index ?? 1;
			const enemyMaxHp = calculateMaxHp(enemyData.stats, enemyLevel);
			battle = {
				status: 'ACTIVE',
				turn: 1,
				playerUserPokemonId: userPokemonId,
				enemyPokemonId: enemyData.id,
				enemyLevel,
				enemyCurrentHp: enemyMaxHp,
				enemyMaxHp,
				playerMovePp: this.initialPp(playerData),
				enemyMovePp: this.initialPp(enemyData),
				participatingPokemonIds: [userPokemonId],
				experienceMultiplier: node.type === 'BOSS' ? 1.5 : 1,
			};
			const saved = await this.userMapRepository.startBattle(
				userId,
				this.toJson(battle),
				player.id,
				playerCurrentHp,
			);
			if (!saved) {
				throw new ConflictException('A batalha foi iniciada em outra requisição');
			}
		}

		const enemyData = await this.getSpecies(battle.enemyPokemonId);
		return this.toBattleResponse(battle, player, playerData, enemyData);
	}

	async get(userId: string): Promise<BattleStateResponse> {
		const battle = await this.findActiveBattle(userId);
		const player = await this.getPartyPokemon(userId, battle.playerUserPokemonId);
		const [playerData, enemyData] = await Promise.all([
			this.getSpecies(player.pokemonId),
			this.getSpecies(battle.enemyPokemonId),
		]);
		return this.toBattleResponse(battle, player, playerData, enemyData);
	}

	async turn(userId: string, moveId: number): Promise<BattleTurnResponse> {
		const battle = await this.findActiveBattle(userId);
		if (battle.status !== 'ACTIVE') {
			throw new BadRequestException('Escolha outro Pokémon saudável para continuar a batalha');
		}

		const player = await this.getPartyPokemon(userId, battle.playerUserPokemonId);
		const [playerData, enemyData] = await Promise.all([
			this.getSpecies(player.pokemonId),
			this.getSpecies(battle.enemyPokemonId),
		]);
		this.requireSixMoves(playerData);
		this.requireSixMoves(enemyData);

		const playerMove = this.toMoves(playerData).find((move) => move.id === moveId);
		if (!playerMove) {
			throw new BadRequestException('Esse movimento não pertence ao Pokémon ativo');
		}
		if ((battle.playerMovePp[String(moveId)] ?? 0) <= 0) {
			throw new BadRequestException('Esse movimento não possui PP restante');
		}

		const enemyMove = this.chooseEnemyMove(enemyData, battle.enemyMovePp);
		const playerMaxHp = calculateMaxHp(player.pokemon.stats, player.level);
		let playerHp = Math.min(player.currentHp ?? playerMaxHp, playerMaxHp);
		let enemyHp = battle.enemyCurrentHp;
		const playerFirst = this.getSpeed(player.pokemon.stats) === this.getSpeed(enemyData.stats)
			? randomInt(2) === 0
			: this.getSpeed(player.pokemon.stats) > this.getSpeed(enemyData.stats);

		let playerDamage = 0;
		let enemyDamage = 0;
		if (enemyHp > 0 && playerHp > 0) {
			if (playerFirst) {
				playerDamage = this.performAttack(player.pokemon, player.level, playerMove, enemyData);
				enemyHp = Math.max(0, enemyHp - playerDamage);
				if (enemyHp > 0) {
					enemyDamage = this.performAttack(enemyData, battle.enemyLevel, enemyMove, player.pokemon);
					playerHp = Math.max(0, playerHp - enemyDamage);
				}
			} else {
				enemyDamage = this.performAttack(enemyData, battle.enemyLevel, enemyMove, player.pokemon);
				playerHp = Math.max(0, playerHp - enemyDamage);
				if (playerHp > 0) {
					playerDamage = this.performAttack(player.pokemon, player.level, playerMove, enemyData);
					enemyHp = Math.max(0, enemyHp - playerDamage);
				}
			}
		}

		const playerMovePp = { ...battle.playerMovePp, [String(moveId)]: battle.playerMovePp[String(moveId)] - 1 };
		const enemyMovePp = { ...battle.enemyMovePp };
		if (enemyMove.id > 0 && enemyMovePp[String(enemyMove.id)] > 0) {
			enemyMovePp[String(enemyMove.id)] -= 1;
		}

		const party = await this.userMapRepository.findParty(userId);
		const anotherHealthyPokemonExists = party.some((member) =>
			member.id !== player.id &&
			(member.currentHp ?? calculateMaxHp(member.pokemon.stats, member.level)) > 0,
		);
		const outcome = enemyHp === 0
			? 'VICTORY'
			: playerHp === 0 && !anotherHealthyPokemonExists
				? 'DEFEAT'
				: playerHp === 0
					? 'PLAYER_FAINTED'
					: 'ACTIVE';

		const nextBattle: ActiveBattle | null = outcome === 'VICTORY' || outcome === 'DEFEAT'
			? null
			: {
				...battle,
				status: outcome === 'PLAYER_FAINTED' ? 'PLAYER_FAINTED' : 'ACTIVE',
				turn: battle.turn + 1,
				enemyCurrentHp: enemyHp,
				playerMovePp,
				enemyMovePp,
				participatingPokemonIds: battle.participatingPokemonIds ?? [battle.playerUserPokemonId],
			};
		const experienceAwarded = outcome === 'VICTORY'
			? this.calculateExperienceAwards(
				party,
				player.id,
				playerHp,
				battle.participatingPokemonIds ?? [battle.playerUserPokemonId],
				enemyData.baseExperience,
				battle.enemyLevel,
				battle.experienceMultiplier ?? 1,
			)
			: [];
		const saved = await this.userMapRepository.updateBattle(
			userId,
			battle.turn,
			nextBattle ? this.toJson(nextBattle) : null,
			player.id,
			playerHp,
			experienceAwarded.map(({ userPokemonId, amount }) => ({
				userPokemonId,
				experience: amount,
			})),
			outcome === 'VICTORY'
				? { pokemonId: enemyData.id, level: battle.enemyLevel }
				: null,
		);
		if (!saved) {
			throw new ConflictException('A batalha foi atualizada em outra requisição');
		}

		return {
			outcome,
			experienceAwarded,
			captureAvailable: outcome === 'VICTORY',
			capturePokemonId: outcome === 'VICTORY' ? enemyData.id : null,
			turn: battle.turn,
			player: { userPokemonId: player.id, currentHp: playerHp, maxHp: playerMaxHp, damage: enemyDamage },
			enemy: { id: enemyData.id, currentHp: enemyHp, maxHp: battle.enemyMaxHp, damage: playerDamage },
			playerMove: { id: playerMove.id, name: playerMove.name },
			enemyMove: enemyMove.id === 0 ? null : { id: enemyMove.id, name: enemyMove.name },
			nextTurn: nextBattle?.turn ?? null,
		};
	}

	async captureAfterVictory(userId: string): Promise<BattleCaptureResponse> {
		const captureSucceeded = randomInt(100) < 30;
		const resolution = await this.userMapRepository.resolvePendingCapture(
			userId,
			captureSucceeded,
		);
		if (resolution.status === 'NOT_AVAILABLE') {
			throw new BadRequestException('Não há captura pendente após uma vitória');
		}

		return this.toCaptureResponse(resolution);
	}

	private toCaptureResponse(resolution: Exclude<BattleCaptureResolution, { status: 'NOT_AVAILABLE' }>): BattleCaptureResponse {
		if (resolution.status === 'FAILED') {
			return {
				outcome: 'FAILED',
				item: 'POKE_BALL',
				chance: 30,
				pokemon: null,
				alreadyOwned: false,
			};
		}
		return {
			outcome: 'CAPTURED',
			item: 'POKE_BALL',
			chance: 30,
			pokemon: {
				userPokemonId: resolution.pokemon.id,
				pokemonId: resolution.pokemon.pokemonId,
				level: resolution.pokemon.level,
			},
			alreadyOwned: resolution.alreadyOwned,
		};
	}

	private calculateExperienceAwards(
		party: UserPokemonWithPokemon[],
		activePokemonId: string,
		activePokemonHp: number,
		participatingPokemonIds: string[],
		baseExperience: number,
		defeatedLevel: number,
		multiplier: number,
	): Array<{ userPokemonId: string; amount: number }> {
		const participants = party.filter((member) => {
			if (!participatingPokemonIds.includes(member.id)) {
				return false;
			}
			const currentHp = member.id === activePokemonId
				? activePokemonHp
				: member.currentHp ?? calculateMaxHp(member.pokemon.stats, member.level);
			return currentHp > 0;
		});
		if (participants.length === 0) {
			throw new InternalServerErrorException('Nenhum Pokémon participante sobreviveu à vitória');
		}

		const amount = calculateBattleExperience(
			baseExperience,
			defeatedLevel,
			participants.length,
			multiplier,
		);
		return participants.map(({ id }) => ({ userPokemonId: id, amount }));
	}

	private async findActiveBattle(userId: string): Promise<ActiveBattle> {
		const progress = await this.userMapRepository.findByUserId(userId);
		if (!progress) {
			throw new NotFoundException('Não existe uma batalha ativa');
		}
		const battle = progress.activeBattleData;
		if (!isActiveBattle(battle)) {
			throw new NotFoundException('Não existe uma batalha ativa');
		}
		if (!isRoguelikeMap(progress.mapData)) {
			throw new InternalServerErrorException('O mapa salvo para esta batalha é inválido');
		}
		const node = progress.mapData.floors
			.flatMap(({ nodes }) => nodes)
			.find(({ id }) => id === progress.currentNodeId);
		if (!node || (node.type !== 'BATTLE' && node.type !== 'BOSS')) {
			throw new InternalServerErrorException('A batalha não está vinculada a um encontro válido');
		}

		return {
			status: battle.status,
			turn: battle.turn,
			playerUserPokemonId: battle.playerUserPokemonId,
			enemyPokemonId: battle.enemyPokemonId,
			enemyLevel: battle.enemyLevel,
			enemyCurrentHp: battle.enemyCurrentHp,
			enemyMaxHp: battle.enemyMaxHp,
			playerMovePp: battle.playerMovePp,
			enemyMovePp: battle.enemyMovePp,
			participatingPokemonIds: battle.participatingPokemonIds
				?? [battle.playerUserPokemonId],
			experienceMultiplier: battle.experienceMultiplier
				?? (node.type === 'BOSS' ? 1.5 : 1),
		};
	}

	private async getPartyPokemon(userId: string, userPokemonId: string): Promise<UserPokemonWithPokemon> {
		const pokemon = await this.userMapRepository.findPartyPokemon(userId, userPokemonId);
		if (!pokemon) {
			throw new NotFoundException('Pokémon não encontrado na party');
		}
		return pokemon;
	}

	private async getSpecies(pokemonId: number): Promise<PokemonBattleEncounter> {
		const pokemon = await this.pokemonRepository.findBattleEncounterById(pokemonId);
		if (!pokemon) {
			throw new InternalServerErrorException('Os dados do Pokémon da batalha não foram encontrados');
		}
		return pokemon;
	}

	private requireSixMoves(pokemon: PokemonBattleEncounter): void {
		if (pokemon.moves.length !== 6) {
			throw new InternalServerErrorException(
				`Pokémon ${pokemon.name} não possui os seis movimentos necessários para a batalha`,
			);
		}
	}

	private toMoves(pokemon: PokemonBattleEncounter): BattleMove[] {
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

	private initialPp(pokemon: PokemonBattleEncounter): Record<string, number> {
		return Object.fromEntries(this.toMoves(pokemon).map((move) => [String(move.id), move.pp ?? 1]));
	}

	private chooseEnemyMove(
		pokemon: PokemonBattleEncounter,
		remainingPp: Record<string, number>,
	): BattleMove {
		const available = this.toMoves(pokemon).filter((move) => (remainingPp[String(move.id)] ?? 0) > 0);
		const damagingMoves = available.filter((move) => (move.power ?? 0) > 0);
		const candidates = damagingMoves.length > 0 ? damagingMoves : available;
		if (candidates.length === 0) {
			return { id: 0, name: 'no-move', power: null, accuracy: 100, pp: 0, type: 'normal', damageClass: 'status' };
		}
		return candidates[randomInt(candidates.length)];
	}

	private performAttack(
		attacker: { stats: unknown; types: unknown },
		attackerLevel: number,
		move: BattleMove,
		defender: { stats: unknown },
	): number {
		const power = move.power;
		if (move.id === 0 || power === null || power <= 0) {
			return 0;
		}
		if (move.accuracy !== null && randomInt(1, 101) > move.accuracy) {
			return 0;
		}

		const isPhysical = move.damageClass === 'physical';
		const attack = this.getStat(attacker.stats, isPhysical ? 'attack' : 'special-attack');
		const defense = Math.max(1, this.getStat(defender.stats, isPhysical ? 'defense' : 'special-defense'));
		let damage = Math.floor((((2 * attackerLevel) / 5 + 2) * power * attack / defense) / 50) + 2;
		if (Array.isArray(attacker.types) && attacker.types.includes(move.type)) {
			damage = Math.floor(damage * 1.5);
		}
		return Math.max(1, damage + randomInt(-2, 3));
	}

	private getStat(stats: unknown, name: string): number {
		if (!Array.isArray(stats)) {
			throw new InternalServerErrorException('Os atributos de batalha do Pokémon são inválidos');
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
			throw new InternalServerErrorException(`O Pokémon não possui o atributo ${name}`);
		}
		return stat.baseStat;
	}

	private getSpeed(stats: unknown): number {
		return this.getStat(stats, 'speed');
	}

	private toBattleResponse(
		battle: ActiveBattle,
		player: UserPokemonWithPokemon,
		playerData: PokemonBattleEncounter,
		enemyData?: PokemonBattleEncounter,
	): BattleStateResponse {
		return {
			status: battle.status,
			turn: battle.turn,
			player: {
				userPokemonId: player.id,
				level: player.level,
				currentHp: Math.min(
					player.currentHp ?? calculateMaxHp(player.pokemon.stats, player.level),
					calculateMaxHp(player.pokemon.stats, player.level),
				),
				maxHp: calculateMaxHp(player.pokemon.stats, player.level),
				pokemon: player.pokemon,
				moves: this.toMoves(playerData).map((move) => ({
					...move,
					ppRemaining: battle.playerMovePp[String(move.id)] ?? 0,
				})),
			},
			enemy: {
				id: battle.enemyPokemonId,
				level: battle.enemyLevel,
				currentHp: battle.enemyCurrentHp,
				maxHp: battle.enemyMaxHp,
				pokemon: enemyData
					? {
						id: enemyData.id,
						name: enemyData.name,
						frontSpriteUrl: enemyData.frontSpriteUrl,
						backSpriteUrl: enemyData.backSpriteUrl,
						types: enemyData.types,
						stats: enemyData.stats,
					}
					: null,
				moves: enemyData
					? this.toMoves(enemyData).map((move) => ({
						...move,
						ppRemaining: battle.enemyMovePp[String(move.id)] ?? 0,
					}))
					: [],
			},
		};
	}

	private toJson(battle: ActiveBattle) {
		return JSON.parse(JSON.stringify(battle)) as Prisma.InputJsonValue;
	}
}
