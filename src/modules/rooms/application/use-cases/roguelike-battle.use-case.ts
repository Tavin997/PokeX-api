import {
	BadRequestException,
	ConflictException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { PokemonRarity, Prisma } from '@prisma/client';
import { randomInt } from 'node:crypto';
import {
	BATTLE_MOVE_COUNT,
	BattleMove,
	initialPp,
	NO_MOVE,
	resolveTurn,
	toBattleMoves,
} from '../../../battles/domain/battle-rules';
import {
	PokemonBattleEncounter,
	PokemonEvolutionPokemon,
	PokemonRepository,
} from '../../../pokemon/domain/repositories/pokemon.repository';
import { calculateMaxHp } from '../../../users/domain/entities/pokemon-health';
import { calculateBattleExperience, MAX_POKEMON_LEVEL } from '../../../users/domain/entities/pokemon-experience';
import { drawCaptureChance } from '../../../pokemon/domain/entities/pokemon-rarity';
import {
	ActiveBattle,
	BattleStatus,
	isActiveBattle,
} from '../../domain/entities/active-battle.entity';
import { BATTLE_VICTORY_COINS, BOSS_VICTORY_COINS } from '../../domain/entities/match-rewards';
import { isRoguelikeMap, MapNodeType } from '../../domain/entities/roguelike-map.entity';

const ENCOUNTER_NODE_TYPES: MapNodeType[] = ['BATTLE', 'EVENT', 'BOSS'];
import {
	BattleCaptureResolution,
	CampaignPartyPokemon,
	UserMapRepository,
} from '../../domain/repositories/user-map.repository';

export interface BattleStateResponse {
	status: BattleStatus;
	turn: number;
	player: {
		userPokemonId: string;
		level: number;
		currentHp: number;
		maxHp: number;
		// The current form: the evolution when the Pokémon evolved in this campaign.
		pokemon: CampaignPartyPokemon['pokemon'];
		basePokemonId: number;
		canEvolve: boolean;
		evolutionOptions: PokemonEvolutionPokemon[];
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
			rarity: PokemonRarity;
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
	coinsAwarded: number;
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
	rarity: PokemonRarity;
	chance: number;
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
		if (!node || !ENCOUNTER_NODE_TYPES.includes(node.type)) {
			throw new BadRequestException('A casa atual não possui batalha');
		}

		const player = await this.getPartyPokemon(userId, userPokemonId);
		const playerData = await this.getSpecies(player.pokemon.id);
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
				return this.toBattleResponse(userId, existingBattle, player, playerData, enemyData);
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
			const enemyLevel = Math.min(MAX_POKEMON_LEVEL, floor?.index ?? 1);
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
		return this.toBattleResponse(userId, battle, player, playerData, enemyData);
	}

	async get(userId: string): Promise<BattleStateResponse> {
		const { battle } = await this.findActiveBattle(userId);
		const player = await this.getPartyPokemon(userId, battle.playerUserPokemonId);
		const [playerData, enemyData] = await Promise.all([
			this.getSpecies(player.pokemon.id),
			this.getSpecies(battle.enemyPokemonId),
		]);
		return this.toBattleResponse(userId, battle, player, playerData, enemyData);
	}

	async turn(userId: string, moveId: number): Promise<BattleTurnResponse> {
		const { battle, isBoss } = await this.findActiveBattle(userId);
		if (battle.status !== 'ACTIVE') {
			throw new BadRequestException('Escolha outro Pokémon saudável para continuar a batalha');
		}

		const player = await this.getPartyPokemon(userId, battle.playerUserPokemonId);
		const [playerData, enemyData] = await Promise.all([
			this.getSpecies(player.pokemon.id),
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
		const resolution = resolveTurn(
			{
				combatant: { stats: player.pokemon.stats, types: player.pokemon.types, level: player.level },
				currentHp: Math.min(player.currentHp ?? playerMaxHp, playerMaxHp),
				move: playerMove,
			},
			{
				combatant: { stats: enemyData.stats, types: enemyData.types, level: battle.enemyLevel },
				currentHp: battle.enemyCurrentHp,
				move: enemyMove,
			},
		);
		const playerHp = resolution.sideA.currentHp;
		const enemyHp = resolution.sideB.currentHp;
		const playerDamage = resolution.sideA.damageDealt;
		const enemyDamage = resolution.sideB.damageDealt;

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
		const coinsAwarded = outcome === 'VICTORY'
			? (isBoss ? BOSS_VICTORY_COINS : BATTLE_VICTORY_COINS)
			: 0;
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
			coinsAwarded,
		);
		if (!saved) {
			throw new ConflictException('A batalha foi atualizada em outra requisição');
		}

		return {
			outcome,
			experienceAwarded,
			coinsAwarded,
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

	// Evolving does not use the turn: the Pokémon takes the next stage's stats, types and
	// moves (full PP) at its own level, recovers all HP and stays evolved until the campaign ends.
	async evolve(userId: string, targetPokemonId: number): Promise<BattleStateResponse> {
		const { battle } = await this.findActiveBattle(userId);
		if (battle.status !== 'ACTIVE') {
			throw new BadRequestException('Escolha um Pokémon saudável antes de evoluir');
		}
		if (battle.lastEvolutionTurn === battle.turn) {
			throw new BadRequestException('O Pokémon só pode evoluir um estágio por turno');
		}

		const player = await this.getPartyPokemon(userId, battle.playerUserPokemonId);
		const options = await this.pokemonRepository.findOwnedEvolutions(userId, player.pokemon.id);
		if (!options.some(({ id }) => id === targetPokemonId)) {
			throw new BadRequestException(
				'Esse Pokémon não pode evoluir para a espécie escolhida; tenha a evolução na coleção',
			);
		}
		const evolvedData = await this.getSpecies(targetPokemonId);
		this.requireSixMoves(evolvedData);

		const maxHp = calculateMaxHp(evolvedData.stats, player.level);
		const evolvedBattle: ActiveBattle = {
			...battle,
			playerMovePp: this.initialPp(evolvedData),
			lastEvolutionTurn: battle.turn,
		};
		const result = await this.userMapRepository.evolveBattlePokemon(
			userId,
			battle.turn,
			this.toJson(evolvedBattle),
			player.id,
			player.campaignFormId,
			evolvedData.id,
			maxHp,
		);
		if (result === 'NOT_OWNED') {
			throw new BadRequestException(
				'Esse Pokémon não pode evoluir para a espécie escolhida; tenha a evolução na coleção',
			);
		}
		if (result === 'CONFLICT') {
			throw new ConflictException('A batalha foi atualizada em outra requisição');
		}

		const { moves: _moves, ...evolvedSpecies } = evolvedData;
		const enemyData = await this.getSpecies(battle.enemyPokemonId);
		return this.toBattleResponse(
			userId,
			evolvedBattle,
			{ ...player, campaignFormId: evolvedData.id, currentHp: maxHp, pokemon: evolvedSpecies },
			evolvedData,
			enemyData,
		);
	}

	// The chance is drawn inside the species' rarity window on every attempt.
	async captureAfterVictory(userId: string): Promise<BattleCaptureResponse> {
		const progress = await this.userMapRepository.findByUserId(userId);
		const pokemonId = progress?.pendingCapturePokemonId ?? null;
		if (pokemonId === null) {
			throw new BadRequestException('Não há captura pendente após uma vitória');
		}
		const species = await this.getSpecies(pokemonId);
		const chance = drawCaptureChance(species.rarity);
		const resolution = await this.userMapRepository.resolvePendingCapture(
			userId,
			randomInt(100) < chance,
			pokemonId,
		);
		if (resolution.status === 'NOT_AVAILABLE') {
			throw new BadRequestException('Não há captura pendente após uma vitória');
		}

		return this.toCaptureResponse(resolution, species.rarity, chance);
	}

	private toCaptureResponse(
		resolution: Exclude<BattleCaptureResolution, { status: 'NOT_AVAILABLE' }>,
		rarity: PokemonRarity,
		chance: number,
	): BattleCaptureResponse {
		if (resolution.status === 'FAILED') {
			return {
				outcome: 'FAILED',
				item: 'POKE_BALL',
				rarity,
				chance,
				pokemon: null,
				alreadyOwned: false,
			};
		}
		return {
			outcome: 'CAPTURED',
			item: 'POKE_BALL',
			rarity,
			chance,
			pokemon: {
				userPokemonId: resolution.pokemon.id,
				pokemonId: resolution.pokemon.pokemonId,
				level: resolution.pokemon.level,
			},
			alreadyOwned: resolution.alreadyOwned,
		};
	}

	private calculateExperienceAwards(
		party: CampaignPartyPokemon[],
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

	private async findActiveBattle(userId: string): Promise<{ battle: ActiveBattle; isBoss: boolean }> {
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
		if (!node || !ENCOUNTER_NODE_TYPES.includes(node.type)) {
			throw new InternalServerErrorException('A batalha não está vinculada a um encontro válido');
		}

		return {
			isBoss: node.type === 'BOSS',
			battle: {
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
				lastEvolutionTurn: battle.lastEvolutionTurn,
			},
		};
	}

	private async getPartyPokemon(userId: string, userPokemonId: string): Promise<CampaignPartyPokemon> {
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
		if (pokemon.moves.length !== BATTLE_MOVE_COUNT) {
			throw new InternalServerErrorException(
				`Pokémon ${pokemon.name} não possui os seis movimentos necessários para a batalha`,
			);
		}
	}

	private toMoves(pokemon: PokemonBattleEncounter): BattleMove[] {
		return toBattleMoves(pokemon);
	}

	private initialPp(pokemon: PokemonBattleEncounter): Record<string, number> {
		return initialPp(this.toMoves(pokemon));
	}

	private chooseEnemyMove(
		pokemon: PokemonBattleEncounter,
		remainingPp: Record<string, number>,
	): BattleMove {
		const available = this.toMoves(pokemon).filter((move) => (remainingPp[String(move.id)] ?? 0) > 0);
		const damagingMoves = available.filter((move) => (move.power ?? 0) > 0);
		const candidates = damagingMoves.length > 0 ? damagingMoves : available;
		if (candidates.length === 0) {
			return NO_MOVE;
		}
		return candidates[randomInt(candidates.length)];
	}

	private async toBattleResponse(
		userId: string,
		battle: ActiveBattle,
		player: CampaignPartyPokemon,
		playerData: PokemonBattleEncounter,
		enemyData?: PokemonBattleEncounter,
	): Promise<BattleStateResponse> {
		const evolutionOptions = await this.pokemonRepository.findOwnedEvolutions(userId, player.pokemon.id);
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
				basePokemonId: player.pokemonId,
				canEvolve: battle.status === 'ACTIVE'
					&& battle.lastEvolutionTurn !== battle.turn
					&& evolutionOptions.length > 0,
				evolutionOptions,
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
						rarity: enemyData.rarity,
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
