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
	choiceLockedMoveId,
	chooseAiMove,
	Combatant,
	createCombatant,
	lockedMoveId,
	moveEffectiveness,
	mustRecharge,
	resolveBattleTurn,
	SideKey,
	STRUGGLE,
	TurnResult,
} from '../../../battles/domain/battle-engine';
import { BattleMove, initialPp } from '../../../battles/domain/battle-rules';
import { pokemonStats, StatTable } from '../../../battles/domain/battle-stats';
import { MajorStatus, StageStat } from '../../../battles/domain/move-effects';
import { Matchup, readTypes, typeMatchup } from '../../../battles/domain/type-chart';
import {
	levelUpMoves,
	PokemonBattleEncounter,
	PokemonRepository,
	wildMoves,
} from '../../../pokemon/domain/repositories/pokemon.repository';
import { battleMoveIds } from '../../../pokemon/domain/entities/pokemon-moves';
import {
	applyBattleItem,
	applyMedicine,
	isBattleOnly,
	isMedicine,
	ItemEffect,
	readItemEffect,
	toHeldItem,
} from '../../../items/domain/entities/item-effect';
import { calculateBattleExperience } from '../../../users/domain/entities/pokemon-experience';
import { drawCaptureChance } from '../../../pokemon/domain/entities/pokemon-rarity';
import {
	ActiveBattle,
	BattleStatus,
	isActiveBattle,
} from '../../domain/entities/active-battle.entity';
import {
	BATTLE_VICTORY_COINS,
	BOSS_VICTORY_COINS,
	CAMPAIGN_EXPERIENCE_MULTIPLIER,
} from '../../domain/entities/match-rewards';
import {
	AMULET_COIN_MULTIPLIER,
	CampaignPerks,
	LUCKY_EGG_MULTIPLIER,
	readCampaignPerks,
} from '../../domain/entities/campaign-perks.entity';
import { BALL_BONUS, BALL_NAMES } from '../../domain/entities/capture-balls';
import { encounterLevel, topPartyLevel } from '../../domain/entities/encounter-level';
import { isRoguelikeMap, MapNodeType } from '../../domain/entities/roguelike-map.entity';
import {
	BallCounts,
	BattleCaptureResolution,
	BattleItemUse,
	CampaignPartyPokemon,
	CaptureBall,
	LearnedMoveEvent,
	PokemonEvolutionEvent,
	UserMapRepository,
} from '../../domain/repositories/user-map.repository';

const ENCOUNTER_NODE_TYPES: MapNodeType[] = ['BATTLE', 'EVENT', 'BOSS'];

export type CampaignBattleSide = 'PLAYER' | 'ENEMY';
// Engine events with the side named from the player's point of view (weather and Haze have no side).
type WithPlayerSide<E> = E extends { side: SideKey } ? Omit<E, 'side'> & { side: CampaignBattleSide } : E;
export type CampaignBattleEvent = WithPlayerSide<BattleEvent>;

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
	// Moves learned with this victory's XP (`equipped` false: all four slots were taken).
	learnedMoves: LearnedMoveEvent[];
	// A victory offers a capture only while the trainer has balls (campaign or bag).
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

// `pokeBalls`, `greatBalls`, `ultraBalls`, `masterBalls`: the balls left (campaign + bag) after this attempt.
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

// What the trainer does in a turn: a move, or an item from the bag on a party Pokémon.
type TurnAction =
	| { kind: 'MOVE'; moveId: number }
	| { kind: 'ITEM'; itemId: number; targetUserPokemonId: string | null; moveId: number | null };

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
		const playerMoves = await this.playerMoves(player, playerData);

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
				return this.toBattleResponse(existingBattle, player, playerMoves, enemyData);
			}

			// A new Pokémon comes in: the fainted one's stat changes and confusion leave with it
			// (Protein still boosts the newcomer).
			battle = {
				...existingBattle,
				status: 'ACTIVE',
				playerUserPokemonId: userPokemonId,
				playerMovePp: initialPp(playerMoves),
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
			// The level drawn on entering the node (the one shown to the player); encounters saved
			// before it was stored use the current rule.
			const enemyLevel = progress.activeEncounterLevel ?? encounterLevel(
				progress.mapData,
				node.id,
				topPartyLevel(await this.userMapRepository.findParty(userId)),
			);
			const enemyMoves = this.requireMoves(enemyData.name, wildMoves(enemyData, enemyLevel));
			const enemyMaxHp = pokemonStats(enemyData.stats, enemyLevel).hp;
			battle = {
				status: 'ACTIVE',
				turn: 1,
				playerUserPokemonId: userPokemonId,
				enemyPokemonId: enemyData.id,
				enemyLevel,
				enemyCurrentHp: enemyMaxHp,
				enemyMaxHp,
				playerMovePp: initialPp(playerMoves),
				enemyMovePp: initialPp(enemyMoves),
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
		return this.toBattleResponse(battle, player, playerMoves, enemyData);
	}

	async get(userId: string): Promise<BattleStateResponse> {
		const { battle } = await this.findActiveBattle(userId);
		const player = await this.getPartyPokemon(userId, battle.playerUserPokemonId);
		const [playerData, enemyData] = await Promise.all([
			this.getSpecies(player.pokemon.id),
			this.getSpecies(battle.enemyPokemonId),
		]);
		return this.toBattleResponse(battle, player, await this.playerMoves(player, playerData), enemyData);
	}

	async turn(userId: string, moveId: number): Promise<BattleTurnResponse> {
		return this.playTurn(userId, { kind: 'MOVE', moveId });
	}

	// An item from the bag instead of a move: on the Pokémon fighting (remédios, PP, X items) or on
	// another party Pokémon (remédios, Revive). The wild Pokémon still attacks.
	async useItem(
		userId: string,
		itemId: number,
		targetUserPokemonId: string | null,
		moveId: number | null,
	): Promise<BattleTurnResponse> {
		return this.playTurn(userId, { kind: 'ITEM', itemId, targetUserPokemonId, moveId });
	}

	private async playTurn(userId: string, action: TurnAction): Promise<BattleTurnResponse> {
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
		const playerMoves = await this.playerMoves(player, playerData);
		let playerCombatant = this.toPlayerCombatant(battle, player, playerMoves);
		const enemyCombatant = this.toEnemyCombatant(battle, enemyData);
		let party: CampaignPartyPokemon[];
		let itemUse: BattleItemUse | null = null;
		let itemEvents: BattleEvent[] = [];

		if (action.kind === 'MOVE') {
			if (!canChooseMove(playerCombatant, action.moveId)) {
				const known = activeMoves(playerCombatant).some(({ id }) => id === action.moveId);
				throw new BadRequestException(known
					? choiceLockedMoveId(playerCombatant) !== null
						? 'A Faixa de Escolha prende o Pokémon ao primeiro golpe usado'
						: 'Esse movimento não possui PP restante'
					: 'Esse movimento não pertence ao Pokémon ativo');
			}
			party = await this.userMapRepository.findParty(userId);
		} else {
			const used = await this.prepareItem(
				userId,
				action,
				battle.playerUserPokemonId,
				playerCombatant,
				await this.userMapRepository.findParty(userId),
			);
			playerCombatant = used.combatant;
			party = used.party;
			itemUse = used.itemUse;
			itemEvents = used.events;
		}

		const result = resolveBattleTurn(
			{ combatant: playerCombatant, moveId: action.kind === 'MOVE' ? action.moveId : null, skip: action.kind === 'ITEM' },
			{ combatant: enemyCombatant, moveId: chooseAiMove(enemyCombatant, playerCombatant) },
			{ moveCatalog },
		);
		result.events.unshift(...itemEvents);
		return this.finishTurn(userId, battle, isBoss, balls, perks, player, playerCombatant, enemyData, party, result, itemUse);
	}

	// Checks the item and applies it before the turn; the item is only spent when the turn is saved.
	private async prepareItem(
		userId: string,
		action: Extract<TurnAction, { kind: 'ITEM' }>,
		activeUserPokemonId: string,
		combatant: Combatant,
		party: CampaignPartyPokemon[],
	): Promise<{ combatant: Combatant; party: CampaignPartyPokemon[]; itemUse: BattleItemUse; events: BattleEvent[] }> {
		const stack = await this.userMapRepository.findBagItem(userId, action.itemId);
		if (!stack) {
			throw new BadRequestException('Você não tem esse item');
		}
		const effect = readItemEffect(stack.item.effect);
		if (!effect || (!isMedicine(effect) && !isBattleOnly(effect))) {
			throw new BadRequestException(effect?.kind === 'BALL'
				? 'As Poké Bolas são lançadas depois de vencer a batalha'
				: 'Esse item não pode ser usado na batalha');
		}
		if (lockedMoveId(combatant) !== null || mustRecharge(combatant)) {
			throw new BadRequestException('O Pokémon está preso ao golpe deste turno e não pode receber itens');
		}
		const itemEvent = (targetName: string): BattleEvent => ({
			type: 'ITEM',
			side: 'A',
			itemName: stack.item.name,
			displayName: stack.item.displayName,
			targetName,
		});

		const targetId = action.targetUserPokemonId ?? activeUserPokemonId;
		const target = party.find(({ id }) => id === targetId);
		if (!target) {
			throw new BadRequestException('O Pokémon escolhido não está na equipe');
		}
		if (target.id === activeUserPokemonId) {
			const applied = applyBattleItem(combatant, 'A', effect, action.moveId ?? undefined);
			if (!applied) {
				throw new BadRequestException('Esse item não teria efeito agora');
			}
			return {
				combatant: applied.combatant,
				party,
				itemUse: { itemId: stack.item.id },
				events: [itemEvent(combatant.name), ...applied.events],
			};
		}

		// Another party Pokémon (Revive brings a fainted one back): only remédios.
		const care = isMedicine(effect)
			? applyMedicine(this.careOf(target), effect)
			: null;
		if (!care) {
			throw new BadRequestException(isBattleOnly(effect)
				? 'Esse item só vale para o Pokémon que está lutando'
				: 'Esse item não teria efeito nesse Pokémon');
		}
		return {
			combatant,
			party: party.map((member) => member.id === target.id
				? { ...member, currentHp: care.currentHp, campaignStatus: care.status }
				: member),
			itemUse: {
				itemId: stack.item.id,
				target: { userPokemonId: target.id, currentHp: care.currentHp, status: care.status },
			},
			events: [itemEvent(target.pokemon.name)],
		};
	}

	private careOf(member: CampaignPartyPokemon) {
		return {
			currentHp: Math.min(member.currentHp ?? member.battleStats.hp, member.battleStats.hp),
			maxHp: member.battleStats.hp,
			status: member.campaignStatus,
		};
	}

	private async finishTurn(
		userId: string,
		battle: ActiveBattle,
		isBoss: boolean,
		balls: BallCounts,
		perks: CampaignPerks,
		player: CampaignPartyPokemon,
		playerCombatant: Combatant,
		enemyData: PokemonBattleEncounter,
		party: CampaignPartyPokemon[],
		result: TurnResult,
		itemUse: BattleItemUse | null,
	): Promise<BattleTurnResponse> {
		const playerHp = result.A.currentHp;
		const enemyHp = result.B.currentHp;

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
			&& balls.pokeBalls + balls.greatBalls + balls.ultraBalls + balls.masterBalls > 0;
		const experienceAwarded = outcome === 'VICTORY'
			? this.calculateExperienceAwards(
				party,
				player.id,
				playerHp,
				battle.participatingPokemonIds ?? [battle.playerUserPokemonId],
				enemyData.baseExperience,
				battle.enemyLevel,
				CAMPAIGN_EXPERIENCE_MULTIPLIER * (battle.experienceMultiplier ?? 1) * (perks.luckyEgg ? LUCKY_EGG_MULTIPLIER : 1),
			)
			: [];
		// The shop's Amulet Coin, or one held by a Pokémon that fought, doubles the coins (not both).
		const participants = battle.participatingPokemonIds ?? [battle.playerUserPokemonId];
		const amuletCoin = perks.amuletCoin || party.some((member) =>
			participants.includes(member.id) && this.heldItemOf(member)?.held === 'AMULET_COIN');
		const coinsAwarded = outcome === 'VICTORY'
			? (isBoss ? BOSS_VICTORY_COINS : BATTLE_VICTORY_COINS) * (amuletCoin ? AMULET_COIN_MULTIPLIER : 1)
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
			itemUse,
		);
		if (!saved) {
			throw new ConflictException('A batalha foi atualizada em outra requisição');
		}

		const events = result.events.map((event) =>
			('side' in event ? { ...event, side: SIDE_NAMES[event.side] } : event) as CampaignBattleEvent);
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
			learnedMoves: saved.learnedMoves,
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
	// Great and Ultra Balls add BALL_BONUS points; the Master Ball never fails, but does not work on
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
		const chance = ball === 'MASTER_BALL' ? 100 : Math.min(100, drawn + BALL_BONUS[ball]);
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
		// A held Lucky Egg gives its holder 50% more.
		const withEgg = (member: CampaignPartyPokemon, value: number) =>
			this.heldItemOf(member)?.held === 'LUCKY_EGG' ? Math.floor(value * LUCKY_EGG_MULTIPLIER) : value;
		return [
			...participants.map((member) => ({ userPokemonId: member.id, amount: withEgg(member, amount), shared: false })),
			...standing
				.filter(({ id }) => !participatingPokemonIds.includes(id) && sharedAmount > 0)
				.map((member) => ({ userPokemonId: member.id, amount: withEgg(member, sharedAmount), shared: true })),
		];
	}

	private heldItemOf(member: CampaignPartyPokemon) {
		return toHeldItem(member.heldItem ? readItemEffect(member.heldItem.effect) : null);
	}

	private toPlayerCombatant(
		battle: ActiveBattle,
		player: CampaignPartyPokemon,
		moves: BattleMove[],
	): Combatant {
		return createCombatant({
			name: player.pokemon.name,
			level: player.level,
			types: readTypes(player.pokemon.types),
			stats: player.battleStats,
			currentHp: Math.min(player.currentHp ?? player.battleStats.hp, player.battleStats.hp),
			heldItem: this.heldItemOf(player),
			moves,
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
			moves: this.enemyMoves(battle, enemyData),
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
			balls: await this.userMapRepository.findBallCounts(userId),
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

	private requireMoves(name: string, moves: BattleMove[]): BattleMove[] {
		if (moves.length === 0) {
			throw new InternalServerErrorException(`Pokémon ${name} não possui golpes para a batalha`);
		}
		return moves;
	}

	// The moves the trainer chose for this Pokémon (the default ones when it has none saved yet).
	private async playerMoves(player: CampaignPartyPokemon, species: PokemonBattleEncounter): Promise<BattleMove[]> {
		const moves = await this.pokemonRepository.findMoves(battleMoveIds(player, levelUpMoves(species)));
		return this.requireMoves(player.pokemon.name, moves);
	}

	// The wild Pokémon uses the last four moves its species learns up to its level.
	private enemyMoves(battle: ActiveBattle, enemyData: PokemonBattleEncounter): BattleMove[] {
		return wildMoves(enemyData, battle.enemyLevel);
	}

	private toBattleResponse(
		battle: ActiveBattle,
		player: CampaignPartyPokemon,
		playerMoves: BattleMove[],
		enemyData: PokemonBattleEncounter,
	): BattleStateResponse {
		const playerCombatant = this.toPlayerCombatant(battle, player, playerMoves);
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
				lockedMoveId: lockedMoveId(playerCombatant) ?? choiceLockedMoveId(playerCombatant),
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
				moves: this.enemyMoves(battle, enemyData).map((move) => ({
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
