import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
import { GenerateRoguelikeMapUseCase } from '../src/modules/rooms/application/use-cases/generate-roguelike-map.use-case';
import { RoguelikeBattleUseCase } from '../src/modules/rooms/application/use-cases/roguelike-battle.use-case';
import { pokemonStats } from '../src/modules/battles/domain/battle-stats';
import { UserMapRepository } from '../src/modules/rooms/domain/repositories/user-map.repository';
import {
	calculateBattleExperience,
	calculateLevelFromExperience,
} from '../src/modules/users/domain/entities/pokemon-experience';

const map = new GenerateRoguelikeMapUseCase().execute();
const battleNode = map.floors[1].nodes[0];
const stats = [
	{ name: 'hp', baseStat: 50 },
	{ name: 'attack', baseStat: 100 },
	{ name: 'defense', baseStat: 50 },
	{ name: 'special-attack', baseStat: 100 },
	{ name: 'special-defense', baseStat: 50 },
	{ name: 'speed', baseStat: 250 },
];

function createBattlePokemon(id: number, moveStart: number, power = 20) {
	return {
		id,
		name: `pokemon-${id}`,
		frontSpriteUrl: null,
		backSpriteUrl: null,
		baseExperience: 50,
		types: ['normal'],
		stats,
		// Four moves learned at level 1: the ones a wild one uses.
		learnset: Array.from({ length: 4 }, (_, index) => ({
			level: 1,
			moveId: moveStart + index,
			move: {
				id: moveStart + index,
				name: `move-${moveStart + index}`,
				power,
				accuracy: 100,
				pp: 10,
				type: 'normal',
				damageClass: 'physical',
				effect: {},
			},
		})),
	};
}

// PokemonRepository.findMoves for the player's chosen moves.
function movesOf(species: ReturnType<typeof createBattlePokemon>) {
	return jest.fn((ids: number[]) => Promise.resolve(ids.flatMap((id) =>
		species.learnset.filter(({ move }) => move.id === id).map(({ move }) => move))));
}

function createPlayer(currentHp = 12) {
	return {
		id: 'owned-pokemon-1',
		userId: 'user-1',
		pokemonId: 1,
		inParty: true,
		partySlot: 1,
		level: 1,
		experience: 0,
		currentHp,
		firstEvolutionLevel: 20,
		secondEvolutionLevel: 40,
		campaignStatus: null,
		campaignSleepTurns: null,
		moveIds: [101, 102, 103, 104],
		knownMoveIds: [101, 102, 103, 104],
		heldItemId: null,
		heldItem: null,
		pokemon: { id: 1, name: 'bulbasaur', types: ['grass'], stats },
		battleStats: pokemonStats(stats, 1),
	};
}

describe('roguelike server-authoritative battles', () => {
	function createCaptureUseCase(resolvePendingCapture: jest.Mock, rarity: string, pendingCapturePokemonId: number | null = 25) {
		return Test.createTestingModule({
			providers: [
				RoguelikeBattleUseCase,
				{
					provide: UserMapRepository,
					useValue: {
						resolvePendingCapture,
						findByUserId: jest.fn().mockResolvedValue({ pendingCapturePokemonId }),
					},
				},
				{
					provide: PokemonRepository,
					useValue: { findBattleEncounterById: jest.fn().mockResolvedValue({ id: 25, rarity }) },
				},
			],
		}).compile();
	}

	it('draws the capture chance inside the rarity window of the defeated species', async () => {
		const pokemon = {
			id: 'captured-pokemon',
			pokemonId: 25,
			level: 3,
		};
		const resolvePendingCapture = jest.fn().mockResolvedValue({
			status: 'CAPTURED',
			pokemon,
			alreadyOwned: false,
			evolutions: [],
			balls: { pokeBalls: 1, greatBalls: 0, ultraBalls: 0, masterBalls: 0 },
		});
		const moduleRef = await createCaptureUseCase(resolvePendingCapture, 'COMMON');

		const response = await moduleRef.get(RoguelikeBattleUseCase).captureAfterVictory('user-1');

		expect(response).toEqual({
			outcome: 'CAPTURED',
			item: 'POKE_BALL',
			rarity: 'COMMON',
			chance: expect.any(Number),
			pokemon: { userPokemonId: 'captured-pokemon', pokemonId: 25, level: 3 },
			alreadyOwned: false,
			evolutions: [],
			pokeBalls: 1,
			ultraBalls: 0,
			greatBalls: 0,
			masterBalls: 0,
		});
		expect(response.chance).toBeGreaterThanOrEqual(45);
		expect(response.chance).toBeLessThanOrEqual(60);
		expect(resolvePendingCapture).toHaveBeenCalledWith('user-1', expect.any(Boolean), 25, 'POKE_BALL');
		await moduleRef.close();
	});

	it('uses the narrow legendary window and reports a failed attempt', async () => {
		const resolvePendingCapture = jest.fn().mockResolvedValue({ status: 'FAILED', balls: { pokeBalls: 0, greatBalls: 0, ultraBalls: 0, masterBalls: 0 } });
		const moduleRef = await createCaptureUseCase(resolvePendingCapture, 'LEGENDARY');

		const response = await moduleRef.get(RoguelikeBattleUseCase).captureAfterVictory('user-1');

		expect(response).toMatchObject({ outcome: 'FAILED', rarity: 'LEGENDARY', pokemon: null, pokeBalls: 0 });
		expect(response.chance).toBeGreaterThanOrEqual(1);
		expect(response.chance).toBeLessThanOrEqual(5);
		await moduleRef.close();
	});

	it('refuses a capture without Poké Balls', async () => {
		const resolvePendingCapture = jest.fn().mockResolvedValue({ status: 'NO_BALL' });
		const moduleRef = await createCaptureUseCase(resolvePendingCapture, 'COMMON');

		await expect(moduleRef.get(RoguelikeBattleUseCase).captureAfterVictory('user-1'))
			.rejects.toThrow('Você não tem Poké Bolas');
		await moduleRef.close();
	});

	it('refuses a capture when no victory left one pending', async () => {
		const resolvePendingCapture = jest.fn();
		const moduleRef = await createCaptureUseCase(resolvePendingCapture, 'COMMON', null);

		await expect(moduleRef.get(RoguelikeBattleUseCase).captureAfterVictory('user-1'))
			.rejects.toBeInstanceOf(BadRequestException);
		expect(resolvePendingCapture).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('starts a persisted battle using a Pokémon in the authenticated user party', async () => {
		const player = createPlayer();
		const progress = {
			mapData: map,
			currentNodeId: battleNode.id,
			activeEncounterPokemonId: 25,
			// Drawn when the node was entered: the battle keeps it.
			activeEncounterLevel: 1,
			activeBattleData: null,
		};
		const userMapRepository = {
			findBallCounts: jest.fn().mockResolvedValue({ pokeBalls: 2, greatBalls: 0, ultraBalls: 0, masterBalls: 0 }),
			findByUserId: jest.fn().mockResolvedValue(progress),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			startBattle: jest.fn().mockResolvedValue(true),
			updatePokemonHealth: jest.fn(),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findMoves: movesOf(createBattlePokemon(1, 101, 20)),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) =>
				Promise.resolve(id === 1 ? createBattlePokemon(1, 101) : createBattlePokemon(25, 201)),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				RoguelikeBattleUseCase,
				{ provide: UserMapRepository, useValue: userMapRepository },
				{ provide: PokemonRepository, useValue: pokemonRepository },
			],
		}).compile();

		await expect(
			moduleRef.get(RoguelikeBattleUseCase).start('user-1', player.id),
		).resolves.toMatchObject({
			status: 'ACTIVE',
			turn: 1,
			player: {
				userPokemonId: player.id,
				currentHp: 12,
				maxHp: 12,
			},
			enemy: { id: 25, currentHp: 12, maxHp: 12 },
		});
		expect(userMapRepository.startBattle).toHaveBeenCalledWith(
			'user-1',
			expect.objectContaining({ status: 'ACTIVE', playerUserPokemonId: player.id, enemyLevel: 1 }),
			player.id,
			player.currentHp,
		);
		await moduleRef.close();
	});

	it('calculates the turn on the server and clears the encounter on victory', async () => {
		const player = createPlayer();
		const state = {
			status: 'ACTIVE',
			turn: 3,
			playerUserPokemonId: player.id,
			enemyPokemonId: 25,
			enemyLevel: 1,
			enemyCurrentHp: 1,
			enemyMaxHp: 61,
			playerMovePp: { '101': 5, '102': 10, '103': 10, '104': 10, '105': 10, '106': 10 },
			enemyMovePp: { '201': 10, '202': 10, '203': 10, '204': 10, '205': 10, '206': 10 },
		};
		const userMapRepository = {
			findBallCounts: jest.fn().mockResolvedValue({ pokeBalls: 2, greatBalls: 0, ultraBalls: 0, masterBalls: 0 }),
			findByUserId: jest.fn().mockResolvedValue({
				activeBattleData: state,
				mapData: map,
				currentNodeId: battleNode.id,
				pokeBalls: 2,
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			findParty: jest.fn().mockResolvedValue([player]),
			updateBattle: jest.fn().mockResolvedValue({ evolutions: [], learnedMoves: [] }),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findMoves: movesOf(createBattlePokemon(1, 101, 500)),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) =>
				Promise.resolve(id === 1 ? createBattlePokemon(1, 101, 500) : createBattlePokemon(25, 201)),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				RoguelikeBattleUseCase,
				{ provide: UserMapRepository, useValue: userMapRepository },
				{ provide: PokemonRepository, useValue: pokemonRepository },
			],
		}).compile();

		const response = await moduleRef.get(RoguelikeBattleUseCase).turn('user-1', 101);
		expect(response).toMatchObject({
			outcome: 'VICTORY',
			experienceAwarded: [{ userPokemonId: player.id, amount: 14 }],
			coinsAwarded: 10,
			turn: 3,
			enemy: { currentHp: 0 },
			nextTurn: null,
		});
		expect(userMapRepository.updateBattle).toHaveBeenCalledWith(
			'user-1',
			3,
			null,
			player.id,
			expect.any(Number),
			[{ userPokemonId: player.id, experience: 14 }],
			{ pokemonId: 25, level: 1 },
			10,
			{ status: null, sleepTurns: null },
			null,
		);
		expect(userMapRepository.updateBattle.mock.calls[0][4]).toBe(response.player.currentHp);
		expect(response.events).toContainEqual(expect.objectContaining({ type: 'MOVE', side: 'PLAYER', moveId: 101 }));
		expect(response.events).toContainEqual({ type: 'FAINT', side: 'ENEMY' });
		expect(response.player.currentHp).toBeGreaterThan(0);
		expect(response.player.currentHp).toBeLessThanOrEqual(player.currentHp);
		await moduleRef.close();
	});

	it('offers no capture after a victory when the campaign is out of Poké Balls', async () => {
		const player = createPlayer();
		const state = {
			status: 'ACTIVE',
			turn: 3,
			playerUserPokemonId: player.id,
			enemyPokemonId: 25,
			enemyLevel: 1,
			enemyCurrentHp: 1,
			enemyMaxHp: 61,
			playerMovePp: { '101': 5, '102': 10, '103': 10, '104': 10, '105': 10, '106': 10 },
			enemyMovePp: { '201': 10, '202': 10, '203': 10, '204': 10, '205': 10, '206': 10 },
		};
		const userMapRepository = {
			findBallCounts: jest.fn().mockResolvedValue({ pokeBalls: 0, greatBalls: 0, ultraBalls: 0, masterBalls: 0 }),
			findByUserId: jest.fn().mockResolvedValue({
				activeBattleData: state,
				mapData: map,
				currentNodeId: battleNode.id,
				pokeBalls: 0,
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			findParty: jest.fn().mockResolvedValue([player]),
			updateBattle: jest.fn().mockResolvedValue({ evolutions: [], learnedMoves: [] }),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findMoves: movesOf(createBattlePokemon(1, 101, 500)),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) =>
				Promise.resolve(id === 1 ? createBattlePokemon(1, 101, 500) : createBattlePokemon(25, 201)),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				RoguelikeBattleUseCase,
				{ provide: UserMapRepository, useValue: userMapRepository },
				{ provide: PokemonRepository, useValue: pokemonRepository },
			],
		}).compile();

		const response = await moduleRef.get(RoguelikeBattleUseCase).turn('user-1', 101);
		expect(response).toMatchObject({ outcome: 'VICTORY', captureAvailable: false, capturePokemonId: null });
		expect(userMapRepository.updateBattle.mock.calls[0][6]).toBeNull();
		await moduleRef.close();
	});

	it('pays the boss bonus in coins when the final boss is defeated', async () => {
		const player = createPlayer();
		const userMapRepository = {
			findBallCounts: jest.fn().mockResolvedValue({ pokeBalls: 2, greatBalls: 0, ultraBalls: 0, masterBalls: 0 }),
			findByUserId: jest.fn().mockResolvedValue({
				activeBattleData: {
					status: 'ACTIVE',
					turn: 1,
					playerUserPokemonId: player.id,
					enemyPokemonId: 25,
					enemyLevel: 11,
					enemyCurrentHp: 1,
					enemyMaxHp: 61,
					playerMovePp: { '101': 5, '102': 10, '103': 10, '104': 10, '105': 10, '106': 10 },
					enemyMovePp: { '201': 10, '202': 10, '203': 10, '204': 10, '205': 10, '206': 10 },
				},
				mapData: map,
				currentNodeId: map.bossNodeId,
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			findParty: jest.fn().mockResolvedValue([player]),
			updateBattle: jest.fn().mockResolvedValue({ evolutions: [], learnedMoves: [] }),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findMoves: movesOf(createBattlePokemon(1, 101, 500)),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) =>
				// A slower boss: on a speed tie it could knock the player out before the finishing blow.
				Promise.resolve(id === 1 ? createBattlePokemon(1, 101, 500) : {
					...createBattlePokemon(25, 201),
					stats: stats.map((stat) => (stat.name === 'speed' ? { ...stat, baseStat: 1 } : stat)),
				}),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				RoguelikeBattleUseCase,
				{ provide: UserMapRepository, useValue: userMapRepository },
				{ provide: PokemonRepository, useValue: pokemonRepository },
			],
		}).compile();

		const response = await moduleRef.get(RoguelikeBattleUseCase).turn('user-1', 101);

		expect(response).toMatchObject({ outcome: 'VICTORY', coinsAwarded: 30 });
		expect(userMapRepository.updateBattle.mock.calls[0][7]).toBe(30);
		await moduleRef.close();
	});

	it('splits boss experience among fighters still standing and shares half with the bench', async () => {
		const player = createPlayer();
		const secondPlayer = {
			...createPlayer(10),
			id: 'owned-pokemon-2',
			partySlot: 2,
			pokemonId: 4,
		};
		const faintedParticipant = {
			...createPlayer(0),
			id: 'owned-pokemon-3',
			partySlot: 3,
			pokemonId: 7,
		};
		// Did not fight: the Exp. Share gives it half of a fighter's XP. A fainted bench member gets nothing.
		const benchPokemon = { ...createPlayer(9), id: 'owned-pokemon-4', partySlot: 4, pokemonId: 10 };
		const faintedBench = { ...createPlayer(0), id: 'owned-pokemon-5', partySlot: 5, pokemonId: 13 };
		const state = {
			status: 'ACTIVE',
			turn: 3,
			playerUserPokemonId: player.id,
			enemyPokemonId: 25,
			enemyLevel: 1,
			enemyCurrentHp: 1,
			enemyMaxHp: 61,
			playerMovePp: { '101': 5, '102': 10, '103': 10, '104': 10, '105': 10, '106': 10 },
			enemyMovePp: { '201': 10, '202': 10, '203': 10, '204': 10, '205': 10, '206': 10 },
			participatingPokemonIds: [player.id, secondPlayer.id, faintedParticipant.id],
			experienceMultiplier: 1.5,
		};
		const userMapRepository = {
			findBallCounts: jest.fn().mockResolvedValue({ pokeBalls: 2, greatBalls: 0, ultraBalls: 0, masterBalls: 0 }),
			findByUserId: jest.fn().mockResolvedValue({
				activeBattleData: state,
				mapData: map,
				currentNodeId: battleNode.id,
				pokeBalls: 2,
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			findParty: jest.fn().mockResolvedValue([player, secondPlayer, faintedParticipant, benchPokemon, faintedBench]),
			updateBattle: jest.fn().mockResolvedValue({ evolutions: [], learnedMoves: [] }),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findMoves: movesOf(createBattlePokemon(1, 101, 500)),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) =>
				Promise.resolve(id === 1 ? createBattlePokemon(1, 101, 500) : createBattlePokemon(25, 201)),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				RoguelikeBattleUseCase,
				{ provide: UserMapRepository, useValue: userMapRepository },
				{ provide: PokemonRepository, useValue: pokemonRepository },
			],
		}).compile();

		const response = await moduleRef.get(RoguelikeBattleUseCase).turn('user-1', 101);

		expect(response.experienceAwarded).toEqual([
			{ userPokemonId: player.id, amount: 10, shared: false },
			{ userPokemonId: secondPlayer.id, amount: 10, shared: false },
			{ userPokemonId: benchPokemon.id, amount: 5, shared: true },
		]);
		expect(userMapRepository.updateBattle.mock.calls[0][5]).toEqual([
			{ userPokemonId: player.id, experience: 10 },
			{ userPokemonId: secondPlayer.id, experience: 10 },
			{ userPokemonId: benchPokemon.id, experience: 5 },
		]);
		await moduleRef.close();
	});

	it('rejects a move that does not belong to the active Pokémon', async () => {
		const player = createPlayer();
		const state = {
			status: 'ACTIVE',
			turn: 1,
			playerUserPokemonId: player.id,
			enemyPokemonId: 25,
			enemyLevel: 1,
			enemyCurrentHp: 61,
			enemyMaxHp: 61,
			playerMovePp: { '101': 10 },
			enemyMovePp: { '201': 10 },
		};
		const userMapRepository = {
			findBallCounts: jest.fn().mockResolvedValue({ pokeBalls: 2, greatBalls: 0, ultraBalls: 0, masterBalls: 0 }),
			findByUserId: jest.fn().mockResolvedValue({
				activeBattleData: state,
				mapData: map,
				currentNodeId: battleNode.id,
				pokeBalls: 2,
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findMoves: movesOf(createBattlePokemon(1, 101, 20)),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) =>
				Promise.resolve(id === 1 ? createBattlePokemon(1, 101) : createBattlePokemon(25, 201)),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				RoguelikeBattleUseCase,
				{ provide: UserMapRepository, useValue: userMapRepository },
				{ provide: PokemonRepository, useValue: pokemonRepository },
			],
		}).compile();

		await expect(
			moduleRef.get(RoguelikeBattleUseCase).turn('user-1', 999),
		).rejects.toBeInstanceOf(BadRequestException);
		await moduleRef.close();
	});
});

describe('Pokémon experience progression', () => {
	it('uses the defeated species base XP, defeated level, bonus, and participant share', () => {
		expect(calculateBattleExperience(50, 5, 1, 1)).toBe(35);
		expect(calculateBattleExperience(50, 5, 1, 1.5)).toBe(53);
		expect(calculateBattleExperience(50, 5, 2, 1)).toBe(17);
	});

	it('uses the medium-fast cumulative level curve and caps at level 100', () => {
		expect(calculateLevelFromExperience(0)).toBe(1);
		expect(calculateLevelFromExperience(7)).toBe(1);
		expect(calculateLevelFromExperience(8)).toBe(2);
		expect(calculateLevelFromExperience(27)).toBe(3);
		expect(calculateLevelFromExperience(1_000_000)).toBe(100);
	});
});
