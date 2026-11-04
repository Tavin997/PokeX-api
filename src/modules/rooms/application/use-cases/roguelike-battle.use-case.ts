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
	activeMoves,
	BattleEvent,
	canChooseMove,
	chooseAiMove,
	Combatant,
	createCombatant,
	lockedMoveId,
	moveEffectiveness,
	mustRecharge,
	resolveBattleTurn,
	SideKey,
	STRUGGLE,
} from '../../../battles/domain/battle-engine';
import { BATTLE_MOVE_COUNT, BattleMove, initialPp, toBattleMoves } from '../../../battles/domain/battle-rules';
import { pokemonStats, StatTable } from '../../../battles/domain/battle-stats';
import { MajorStatus, StageStat } from '../../../battles/domain/move-effects';
import { Matchup, readTypes, typeMatchup } from '../../../battles/domain/type-chart';
import {
	PokemonBattleEncounter,
	PokemonRepository,
} from '../../../pokemon/domain/repositories/pokemon.repository';
import { calculateBattleExperience, MAX_POKEMON_LEVEL } from '../../../users/domain/entities/pokemon-experience';
import { drawCaptureChance } from '../../../pokemon/domain/entities/pokemon-rarity';
import {
	ActiveBattle,
	BattleStatus,
	isActiveBattle,
} from '../../domain/entities/active-battle.entity';
import { BATTLE_VICTORY_COINS, BOSS_VICTORY_COINS } from '../../domain/entities/match-rewards';
import {
	AMULET_COIN_MULTIPLIER,
	CampaignPerks,
	GREAT_BALL_BONUS,
	LUCKY_EGG_MULTIPLIER,
	readCampaignPerks,
} from '../../domain/entities/campaign-perks.entity';
import { isRoguelikeMap, MapNodeType } from '../../domain/entities/roguelike-map.entity';
import {
	BallCounts,
	BattleCaptureResolution,
	CampaignPartyPokemon,
	CaptureBall,
	PokemonEvolutionEvent,
	UserMapRepository,
} from '../../domain/repositories/user-map.repository';

const ENCOUNTER_NODE_TYPES: MapNodeType[] = ['BATTLE', 'EVENT', 'BOSS'];

export type CampaignBattleSide = 'PLAYER' | 'ENEMY';
// Engine events with the side named from the player's point of view.
export type CampaignBattleEvent = Omit<BattleEvent, 'side'> & { side: CampaignBattleSide };

type MoveView = BattleMove & { ppRemaining: number; effectiveness: number | null };

export interface BattleStateResponse {
	status: BattleStatus;
	turn: number;
	// The player's Pokémon types against the wild one's: who has the advantage.
	matchup: Matchup;
	player: {
		userPokemonId: string;
		level: number;
		currentHp: number;
		maxHp: number;
		pokemon: CampaignPartyPokemon['pokemon'];
		stats: StatTable;
		status: MajorStatus | null;
		stages: Partial<Record<StageStat, number>>;
		confused: boolean;
		// Set when the next move is forced (two-turn moves, rampages) or the Pokémon must recharge.
		lockedMoveId: number | null;
		mustRecharge: boolean;
		// `effectiveness` against the wild Pokémon (null for moves that deal no damage).
		moves: MoveView[];
	};
	enemy: {
		id: number;
		level: number;
		currentHp: number;
		maxHp: number;
		stats: StatTable;
		status: MajorStatus | null;
		stages: Partial<Record<StageStat, number>>;
		confused: boolean;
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

// `shared`: the Pokémon did not fight and got its part through the Exp. Share (half of a fighter's).
export type ExperienceAward = { userPokemonId: string; amount: number; shared: boolean };

export interface BattleTurnResponse {
	outcome: 'ACTIVE' | 'PLAYER_FAINTED' | 'VICTORY' | 'DEFEAT';
	experienceAwarded: ExperienceAward[];
	coinsAwarded: number;
	// Pokémon that reached their drawn level with this victory's XP and evolved.
	evolutions: PokemonEvolutionEvent[];
	// A victory offers a capture only while the campaign has Poké Balls.
	captureAvailable: boolean;
	capturePokemonId: number | null;
	turn: number;
	firstSide: CampaignBattleSide;
	// Everything that happened, in order (moves, damage, misses, status, stat changes...).
	events: CampaignBattleEvent[];
	player: {
		userPokemonId: string;
		currentHp: number;
		maxHp: number;
		// HP the player's Pokémon lost to attacks this turn.
		damage: number;
		status: MajorStatus | null;
	};
	enemy: {
		id: number;
		currentHp: number;
		maxHp: number;
		damage: number;
		status: MajorStatus | null;
	};
	// The move actually used (null when the Pokémon could not move).
	playerMove: { id: number; name: string } | null;
	enemyMove: { id: number; name: string } | null;
	nextTurn: number | null;
}

// `pokeBalls`, `greatBalls`, `masterBalls`: the balls left in the campaign after this attempt.
export interface BattleCaptureResponse extends BallCounts {
	outcome: 'CAPTURED' | 'FAILED';
	// The ball thrown.
	item: CaptureBall;
	rarity: PokemonRarity;
	chance: number;
	pokemon: { userPokemonId: string; pokemonId: number; level: number } | null;
	alreadyOwned: boolean;
	// Set when the captured Pokémon was already past its drawn levels and arrived evolved.
	evolutions: PokemonEvolutionEvent[];
}

const BALL_NAMES: Record<CaptureBall, string> = {
	POKE_BALL: 'Poké Bolas',
	GREAT_BALL: 'Grandes Bolas',
	MASTER_BALL: 'Bolas Mestras',
};

// Leftovers, Focus Band and Protein from the shop, applied to the player's Pokémon in every battle.
function playerBattlePerks(perks: CampaignPerks) {
	return {
		volatile: perks.protein ? { stages: { attack: 1, 'special-attack': 1 } } : {},
		side: {
			...(perks.leftovers ? { leftovers: true } : {}),
			...(perks.focusBand ? { focusBand: true } : {}),
		},
	};
}

const SIDE_NAMES: Record<SideKey, CampaignBattleSide> = { A: 'PLAYER', B: 'ENEMY' };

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
		const battlePerks = playerBattlePerks(readCampaignPerks(progress.perks));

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
		const playerMaxHp = player.battleStats.hp;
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

			// A new Pokémon comes in: the fainted one's stat changes and confusion leave with it
			// (Protein still boosts the newcomer).
			battle = {
				...existingBattle,
				status: 'ACTIVE',
				playerUserPokemonId: userPokemonId,
				playerMovePp: this.initialPp(playerData),
				playerVolatile: battlePerks.volatile,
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
			const enemyMaxHp = pokemonStats(enemyData.stats, enemyLevel).hp;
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
				enemyStatus: null,
				enemySleepTurns: 0,
				playerVolatile: battlePerks.volatile,
				enemyVolatile: {},
				playerSide: battlePerks.side,
				enemySide: {},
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
		const { battle } = await this.findActiveBattle(userId);
		const player = await this.getPartyPokemon(userId, battle.playerUserPokemonId);
		const [playerData, enemyData] = await Promise.all([
			this.getSpecies(player.pokemon.id),
			this.getSpecies(battle.enemyPokemonId),
		]);
		return this.toBattleResponse(battle, player, playerData, enemyData);
	}

	async turn(userId: string, moveId: number): Promise<BattleTurnResponse> {
		const { battle, isBoss, balls, perks } = await this.findActiveBattle(userId);
		if (battle.status !== 'ACTIVE') {
			throw new BadRequestException('Escolha outro Pokémon saudável para continuar a batalha');
		}

		const player = await this.getPartyPokemon(userId, battle.playerUserPokemonId);
		const [playerData, enemyData, moveCatalog] = await Promise.all([
			this.getSpecies(player.pokemon.id),
			this.getSpecies(battle.enemyPokemonId),
			this.pokemonRepository.findMoveCatalog(),
		]);
		this.requireSixMoves(playerData);
		this.requireSixMoves(enemyData);

		const playerCombatant = this.toPlayerCombatant(battle, player, playerData);
		const enemyCombatant = this.toEnemyCombatant(battle, enemyData);
		if (!canChooseMove(playerCombatant, moveId)) {
			const known = activeMoves(playerCombatant).some(({ id }) => id === moveId);
			throw new BadRequestException(known
				? 'Esse movimento não possui PP restante'
				: 'Esse movimento não pertence ao Pokémon ativo');
		}

		const result = resolveBattleTurn(
			{ combatant: playerCombatant, moveId },
			{ combatant: enemyCombatant, moveId: chooseAiMove(enemyCombatant, playerCombatant) },
			{ moveCatalog },
		);
		const playerHp = result.A.currentHp;
		const enemyHp = result.B.currentHp;

		const party = await this.userMapRepository.findParty(userId);
		const anotherHealthyPokemonExists = party.some((member) =>
			member.id !== player.id && (member.currentHp ?? member.battleStats.hp) > 0,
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
				playerMovePp: result.A.pp,
				enemyMovePp: result.B.pp,
				enemyStatus: result.B.status,
				enemySleepTurns: result.B.sleepTurns,
				playerVolatile: playerHp === 0 ? {} : result.A.volatile,
				enemyVolatile: result.B.volatile,
				playerSide: result.A.side,
				enemySide: result.B.side,
				participatingPokemonIds: battle.participatingPokemonIds ?? [battle.playerUserPokemonId],
			};
		const captureAvailable = outcome === 'VICTORY'
			&& balls.pokeBalls + balls.greatBalls + balls.masterBalls > 0;
		const experienceAwarded = outcome === 'VICTORY'
			? this.calculateExperienceAwards(
				party,
				player.id,
				playerHp,
				battle.participatingPokemonIds ?? [battle.playerUserPokemonId],
				enemyData.baseExperience,
				battle.enemyLevel,
				(battle.experienceMultiplier ?? 1) * (perks.luckyEgg ? LUCKY_EGG_MULTIPLIER : 1),
			)
			: [];
		const coinsAwarded = outcome === 'VICTORY'
			? (isBoss ? BOSS_VICTORY_COINS : BATTLE_VICTORY_COINS) * (perks.amuletCoin ? AMULET_COIN_MULTIPLIER : 1)
			: 0;
		// A fainted Pokémon loses its status, as in the games.
		const playerStatus = playerHp === 0 ? null : result.A.status;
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
			captureAvailable
				? { pokemonId: enemyData.id, level: battle.enemyLevel }
				: null,
			coinsAwarded,
			{ status: playerStatus, sleepTurns: playerStatus === 'SLEEP' ? result.A.sleepTurns : null },
		);
		if (!saved) {
			throw new ConflictException('A batalha foi atualizada em outra requisição');
		}

		const events = result.events.map((event) => ({ ...event, side: SIDE_NAMES[event.side] }));
		const usedMove = (side: SideKey) => {
			const used = result.events.find((event) => event.type === 'MOVE' && event.side === side);
			return used && used.type === 'MOVE' ? { id: used.moveId, name: used.moveName } : null;
		};
		const attackDamage = (side: SideKey) => result.events.reduce((total, event) =>
			event.type === 'DAMAGE' && event.side === side && event.source === 'MOVE' ? total + event.amount : total, 0);

		return {
			outcome,
			experienceAwarded,
			coinsAwarded,
			evolutions: saved.evolutions,
			captureAvailable,
			capturePokemonId: captureAvailable ? enemyData.id : null,
			turn: battle.turn,
			firstSide: SIDE_NAMES[result.firstSide],
			events,
			player: {
				userPokemonId: player.id,
				currentHp: playerHp,
				maxHp: playerCombatant.stats.hp,
				damage: attackDamage('A'),
				status: playerStatus,
			},
			enemy: {
				id: enemyData.id,
				currentHp: enemyHp,
				maxHp: battle.enemyMaxHp,
				damage: attackDamage('B'),
				status: enemyHp === 0 ? null : result.B.status,
			},
			playerMove: usedMove('A'),
			enemyMove: usedMove('B'),
			nextTurn: nextBattle?.turn ?? null,
		};
	}

	// The chance is drawn inside the species' rarity window on every attempt.
	// The Great Ball adds GREAT_BALL_BONUS points; the Master Ball never fails, but does not work on
	// mythical and legendary Pokémon.
	async captureAfterVictory(userId: string, ball: CaptureBall = 'POKE_BALL'): Promise<BattleCaptureResponse> {
		const progress = await this.userMapRepository.findByUserId(userId);
		const pokemonId = progress?.pendingCapturePokemonId ?? null;
		if (pokemonId === null) {
			throw new BadRequestException('Não há captura pendente após uma vitória');
		}
		const species = await this.getSpecies(pokemonId);
		if (ball === 'MASTER_BALL' && (species.rarity === 'MYTHICAL' || species.rarity === 'LEGENDARY')) {
			throw new BadRequestException('A Bola Mestra não funciona em Pokémon míticos e lendários');
		}
		const drawn = drawCaptureChance(species.rarity);
		const chance = ball === 'MASTER_BALL'
			? 100
			: ball === 'GREAT_BALL'
				? Math.min(100, drawn + GREAT_BALL_BONUS)
				: drawn;
		const resolution = await this.userMapRepository.resolvePendingCapture(
			userId,
			randomInt(100) < chance,
			pokemonId,
			ball,
		);
		if (resolution.status === 'NOT_AVAILABLE') {
			throw new BadRequestException('Não há captura pendente após uma vitória');
		}
		if (resolution.status === 'NO_BALL') {
			throw new BadRequestException(`Você não tem ${BALL_NAMES[ball]}`);
		}

		return this.toCaptureResponse(resolution, ball, species.rarity, chance);
	}

	private toCaptureResponse(
		resolution: Extract<BattleCaptureResolution, { status: 'FAILED' | 'CAPTURED' }>,
		ball: CaptureBall,
		rarity: PokemonRarity,
		chance: number,
	): BattleCaptureResponse {
		if (resolution.status === 'FAILED') {
			return {
				outcome: 'FAILED',
				item: ball,
				rarity,
				chance,
				pokemon: null,
				alreadyOwned: false,
				evolutions: [],
				...resolution.balls,
			};
		}
		return {
			outcome: 'CAPTURED',
			item: ball,
			rarity,
			chance,
			pokemon: {
				userPokemonId: resolution.pokemon.id,
				pokemonId: resolution.pokemon.pokemonId,
				level: resolution.pokemon.level,
			},
			alreadyOwned: resolution.alreadyOwned,
			evolutions: resolution.evolutions,
			...resolution.balls,
		};
	}

	// Explosion, recoil or Leech Seed can win the battle with no participant standing: no XP then.
	// Exp. Share: every other party Pokémon still standing gets half of a fighter's share.
	private calculateExperienceAwards(
		party: CampaignPartyPokemon[],
		activePokemonId: string,
		activePokemonHp: number,
		participatingPokemonIds: string[],
		baseExperience: number,
		defeatedLevel: number,
		multiplier: number,
	): ExperienceAward[] {
		const standing = party.filter((member) => {
			const currentHp = member.id === activePokemonId
				? activePokemonHp
				: member.currentHp ?? member.battleStats.hp;
			return currentHp > 0;
		});
		const participants = standing.filter(({ id }) => participatingPokemonIds.includes(id));
		if (participants.length === 0) {
			return [];
		}

		const amount = calculateBattleExperience(
			baseExperience,
			defeatedLevel,
			participants.length,
			multiplier,
		);
		const sharedAmount = Math.floor(amount / 2);
		return [
			...participants.map(({ id }) => ({ userPokemonId: id, amount, shared: false })),
			...standing
				.filter(({ id }) => !participatingPokemonIds.includes(id) && sharedAmount > 0)
				.map(({ id }) => ({ userPokemonId: id, amount: sharedAmount, shared: true })),
		];
	}

	private toPlayerCombatant(
		battle: ActiveBattle,
		player: CampaignPartyPokemon,
		playerData: PokemonBattleEncounter,
	): Combatant {
		return createCombatant({
			name: player.pokemon.name,
			level: player.level,
			types: readTypes(player.pokemon.types),
			stats: player.battleStats,
			currentHp: Math.min(player.currentHp ?? player.battleStats.hp, player.battleStats.hp),
			moves: this.toMoves(playerData),
			pp: { ...battle.playerMovePp },
			status: player.campaignStatus,
			sleepTurns: player.campaignSleepTurns ?? 0,
			volatile: battle.playerVolatile ?? {},
			side: battle.playerSide ?? {},
		});
	}

	private toEnemyCombatant(battle: ActiveBattle, enemyData: PokemonBattleEncounter): Combatant {
		return createCombatant({
			name: enemyData.name,
			level: battle.enemyLevel,
			types: readTypes(enemyData.types),
			stats: { ...pokemonStats(enemyData.stats, battle.enemyLevel), hp: battle.enemyMaxHp },
			currentHp: battle.enemyCurrentHp,
			moves: this.toMoves(enemyData),
			pp: { ...battle.enemyMovePp },
			status: battle.enemyStatus ?? null,
			sleepTurns: battle.enemySleepTurns ?? 0,
			volatile: battle.enemyVolatile ?? {},
			side: battle.enemySide ?? {},
		});
	}

	private async findActiveBattle(
		userId: string,
	): Promise<{ battle: ActiveBattle; isBoss: boolean; balls: BallCounts; perks: CampaignPerks }> {
		const progress = await this.userMapRepository.findByUserId(userId);
		if (!progress) {
			throw new NotFoundException('Não existe uma batalha ativa');
		}
		const savedBattle = progress.activeBattleData;
		if (!isActiveBattle(savedBattle)) {
			throw new NotFoundException('Não existe uma batalha ativa');
		}
		const battle: ActiveBattle = savedBattle;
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
			balls: {
				pokeBalls: progress.pokeBalls ?? 0,
				greatBalls: progress.greatBalls ?? 0,
				masterBalls: progress.masterBalls ?? 0,
			},
			perks: readCampaignPerks(progress.perks),
			battle: {
				...battle,
				participatingPokemonIds: battle.participatingPokemonIds
					?? [battle.playerUserPokemonId],
				experienceMultiplier: battle.experienceMultiplier
					?? (node.type === 'BOSS' ? 1.5 : 1),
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

	private toBattleResponse(
		battle: ActiveBattle,
		player: CampaignPartyPokemon,
		playerData: PokemonBattleEncounter,
		enemyData: PokemonBattleEncounter,
	): BattleStateResponse {
		const playerCombatant = this.toPlayerCombatant(battle, player, playerData);
		const enemyCombatant = this.toEnemyCombatant(battle, enemyData);
		const enemyTypes = activeTypes(enemyCombatant);
		// A transformed Pokémon shows the copied moves with their own PP.
		const playerPp = playerCombatant.volatile.transform?.pp ?? battle.playerMovePp;
		const moves = activeMoves(playerCombatant).map((move) => ({
			...move,
			ppRemaining: playerPp[String(move.id)] ?? 0,
			effectiveness: moveEffectiveness(move, enemyTypes),
		}));
		return {
			status: battle.status,
			turn: battle.turn,
			matchup: typeMatchup(activeTypes(playerCombatant), enemyTypes),
			player: {
				userPokemonId: player.id,
				level: player.level,
				currentHp: playerCombatant.currentHp,
				maxHp: playerCombatant.stats.hp,
				pokemon: player.pokemon,
				stats: playerCombatant.stats,
				status: playerCombatant.status,
				stages: playerCombatant.volatile.stages ?? {},
				confused: (playerCombatant.volatile.confusionTurns ?? 0) > 0,
				lockedMoveId: lockedMoveId(playerCombatant),
				mustRecharge: mustRecharge(playerCombatant),
				moves: moves.length > 0 && moves.every(({ ppRemaining }) => ppRemaining <= 0)
					? [...moves, { ...STRUGGLE, ppRemaining: 1, effectiveness: 1 }]
					: moves,
			},
			enemy: {
				id: battle.enemyPokemonId,
				level: battle.enemyLevel,
				currentHp: battle.enemyCurrentHp,
				maxHp: battle.enemyMaxHp,
				stats: enemyCombatant.stats,
				status: enemyCombatant.status,
				stages: enemyCombatant.volatile.stages ?? {},
				confused: (enemyCombatant.volatile.confusionTurns ?? 0) > 0,
				pokemon: {
					id: enemyData.id,
					name: enemyData.name,
					rarity: enemyData.rarity,
					frontSpriteUrl: enemyData.frontSpriteUrl,
					backSpriteUrl: enemyData.backSpriteUrl,
					types: enemyData.types,
					stats: enemyData.stats,
				},
				moves: this.toMoves(enemyData).map((move) => ({
					...move,
					ppRemaining: battle.enemyMovePp[String(move.id)] ?? 0,
				})),
			},
		};
	}

	private toJson(battle: ActiveBattle) {
		return JSON.parse(JSON.stringify(battle)) as Prisma.InputJsonValue;
	}
}

function activeTypes(combatant: Combatant): string[] {
	return combatant.volatile.transform?.types ?? combatant.types;
}
