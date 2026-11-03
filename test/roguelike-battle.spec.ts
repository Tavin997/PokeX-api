import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
import { GenerateRoguelikeMapUseCase } from '../src/modules/rooms/application/use-cases/generate-roguelike-map.use-case';
import { RoguelikeBattleUseCase } from '../src/modules/rooms/application/use-cases/roguelike-battle.use-case';
import { trainerPokemonStats } from '../src/modules/battles/domain/battle-stats';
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
		moves: Array.from({ length: 6 }, (_, index) => ({
			move: {
				id: moveStart + index,
				name: `move-${moveStart + index}`,
				power,
				accuracy: 100,
				pp: 10,
				type: 'normal',
				damageClass: 'physical',
			},
		})),
	};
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
		statPoints: null,
		campaignStatus: null,
		campaignSleepTurns: null,
		pokemon: { id: 1, name: 'bulbasaur', types: ['grass'], stats },
		battleStats: trainerPokemonStats({ level: 1, statPoints: null }, stats),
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
		});
		expect(response.chance).toBeGreaterThanOrEqual(45);
		expect(response.chance).toBeLessThanOrEqual(60);
		expect(resolvePendingCapture).toHaveBeenCalledWith('user-1', expect.any(Boolean), 25);
		await moduleRef.close();
	});

	it('uses the narrow legendary window and reports a failed attempt', async () => {
		const resolvePendingCapture = jest.fn().mockResolvedValue({ status: 'FAILED' });
		const moduleRef = await createCaptureUseCase(resolvePendingCapture, 'LEGENDARY');

		const response = await moduleRef.get(RoguelikeBattleUseCase).captureAfterVictory('user-1');

		expect(response).toMatchObject({ outcome: 'FAILED', rarity: 'LEGENDARY', pokemon: null });
		expect(response.chance).toBeGreaterThanOrEqual(1);
		expect(response.chance).toBeLessThanOrEqual(5);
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
			activeBattleData: null,
		};
		const userMapRepository = {
			findByUserId: jest.fn().mockResolvedValue(progress),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			startBattle: jest.fn().mockResolvedValue(true),
			updatePokemonHealth: jest.fn(),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) =>
				Promise.resolve(id === 1 ? createBattlePokemon(1, 101) : createBattlePokemon(25, 201)),
			),
			findOwnedEvolutions: jest.fn().mockResolvedValue([]),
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
				basePokemonId: 1,
				canEvolve: false,
				evolutionOptions: [],
			},
			enemy: { id: 25, currentHp: 12, maxHp: 12 },
		});
		expect(userMapRepository.startBattle).toHaveBeenCalledWith(
			'user-1',
			expect.objectContaining({ status: 'ACTIVE', playerUserPokemonId: player.id }),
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
			findByUserId: jest.fn().mockResolvedValue({
				activeBattleData: state,
				mapData: map,
				currentNodeId: battleNode.id,
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			findParty: jest.fn().mockResolvedValue([player]),
			updateBattle: jest.fn().mockResolvedValue(true),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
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
			experienceAwarded: [{ userPokemonId: player.id, amount: 7 }],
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
			[{ userPokemonId: player.id, experience: 7 }],
			{ pokemonId: 25, level: 1 },
			10,
			{ status: null, sleepTurns: null },
		);
		expect(userMapRepository.updateBattle.mock.calls[0][4]).toBe(response.player.currentHp);
		expect(response.events).toContainEqual(expect.objectContaining({ type: 'MOVE', side: 'PLAYER', moveId: 101 }));
		expect(response.events).toContainEqual({ type: 'FAINT', side: 'ENEMY' });
		expect(response.player.currentHp).toBeGreaterThan(0);
		expect(response.player.currentHp).toBeLessThanOrEqual(player.currentHp);
		await moduleRef.close();
	});

	it('pays the boss bonus in coins when the final boss is defeated', async () => {
		const player = createPlayer();
		const userMapRepository = {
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
			updateBattle: jest.fn().mockResolvedValue(true),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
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

	it('splits boss experience among participating Pokémon still standing', async () => {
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
			findByUserId: jest.fn().mockResolvedValue({
				activeBattleData: state,
				mapData: map,
				currentNodeId: battleNode.id,
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			findParty: jest.fn().mockResolvedValue([player, secondPlayer, faintedParticipant]),
			updateBattle: jest.fn().mockResolvedValue(true),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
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
			{ userPokemonId: player.id, amount: 5 },
			{ userPokemonId: secondPlayer.id, amount: 5 },
		]);
		expect(userMapRepository.updateBattle.mock.calls[0][5]).toEqual([
			{ userPokemonId: player.id, experience: 5 },
			{ userPokemonId: secondPlayer.id, experience: 5 },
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
			findByUserId: jest.fn().mockResolvedValue({
				activeBattleData: state,
				mapData: map,
				currentNodeId: battleNode.id,
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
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

	describe('evolving during the campaign', () => {
		const evolvedStats = [
			{ name: 'hp', baseStat: 150 },
			{ name: 'attack', baseStat: 120 },
			{ name: 'defense', baseStat: 80 },
			{ name: 'special-attack', baseStat: 120 },
			{ name: 'special-defense', baseStat: 80 },
			{ name: 'speed', baseStat: 300 },
		];
		const ivysaurOption = {
			id: 2,
			name: 'ivysaur',
			frontSpriteUrl: null,
			backSpriteUrl: null,
			types: ['grass'],
			stats: evolvedStats,
		};

		function createEvolutionUseCase(state: Record<string, unknown>, options = [ivysaurOption]) {
			const player = { ...createPlayer(3), campaignFormId: null, basePokemon: createPlayer().pokemon };
			const userMapRepository = {
				findByUserId: jest.fn().mockResolvedValue({
					activeBattleData: state,
					mapData: map,
					currentNodeId: battleNode.id,
				}),
				findPartyPokemon: jest.fn().mockResolvedValue(player),
				evolveBattlePokemon: jest.fn().mockResolvedValue('EVOLVED'),
			};
			const pokemonRepository = {
				findMoveCatalog: jest.fn().mockResolvedValue([]),
				findBattleEncounterById: jest.fn().mockImplementation((id: number) =>
					Promise.resolve(id === 2
						? { ...createBattlePokemon(2, 301), name: 'ivysaur', stats: evolvedStats }
						: createBattlePokemon(id, 201)),
				),
				findOwnedEvolutions: jest.fn().mockImplementation((_userId: string, pokemonId: number) =>
					Promise.resolve(pokemonId === 1 ? options : []),
				),
			};
			return {
				player,
				userMapRepository,
				pokemonRepository,
				useCase: new RoguelikeBattleUseCase(
					userMapRepository as unknown as UserMapRepository,
					pokemonRepository as unknown as PokemonRepository,
				),
			};
		}

		const activeState = {
			status: 'ACTIVE',
			turn: 4,
			playerUserPokemonId: 'owned-pokemon-1',
			enemyPokemonId: 25,
			enemyLevel: 1,
			enemyCurrentHp: 10,
			enemyMaxHp: 12,
			playerMovePp: { '101': 1, '102': 10, '103': 10, '104': 10, '105': 10, '106': 10 },
			enemyMovePp: { '201': 10, '202': 10, '203': 10, '204': 10, '205': 10, '206': 10 },
		};

		it('takes the evolution stats and moves at the base level and restores all HP', async () => {
			const { useCase, userMapRepository } = createEvolutionUseCase(activeState);

			const response = await useCase.evolve('user-1', 2);

			expect(userMapRepository.evolveBattlePokemon).toHaveBeenCalledWith(
				'user-1',
				4,
				expect.objectContaining({
					turn: 4,
					lastEvolutionTurn: 4,
					playerMovePp: { '301': 10, '302': 10, '303': 10, '304': 10, '305': 10, '306': 10 },
				}),
				'owned-pokemon-1',
				null,
				2,
				14,
			);
			expect(response).toMatchObject({
				status: 'ACTIVE',
				turn: 4,
				player: {
					level: 1,
					currentHp: 14,
					maxHp: 14,
					basePokemonId: 1,
					canEvolve: false,
					evolutionOptions: [],
					pokemon: { id: 2, name: 'ivysaur' },
				},
			});
			expect(response.player.moves.map(({ id }) => id)).toEqual([301, 302, 303, 304, 305, 306]);
			expect(response.player.pokemon).not.toHaveProperty('moves');
		});

		it('needs the evolution in the collection', async () => {
			const { useCase, userMapRepository } = createEvolutionUseCase(activeState, []);

			await expect(useCase.evolve('user-1', 2)).rejects.toThrow(
				'Esse Pokémon não pode evoluir para a espécie escolhida; tenha a evolução na coleção',
			);
			expect(userMapRepository.evolveBattlePokemon).not.toHaveBeenCalled();
		});

		it('only evolves one stage per turn and never a fainted Pokémon', async () => {
			const evolvedThisTurn = createEvolutionUseCase({ ...activeState, lastEvolutionTurn: 4 });
			await expect(evolvedThisTurn.useCase.evolve('user-1', 2)).rejects.toThrow(
				'O Pokémon só pode evoluir um estágio por turno',
			);

			const fainted = createEvolutionUseCase({ ...activeState, status: 'PLAYER_FAINTED' });
			await expect(fainted.useCase.evolve('user-1', 2)).rejects.toBeInstanceOf(BadRequestException);
		});

		it('reports when the evolution was sold before it was saved', async () => {
			const { useCase, userMapRepository } = createEvolutionUseCase(activeState);
			userMapRepository.evolveBattlePokemon.mockResolvedValue('NOT_OWNED');

			await expect(useCase.evolve('user-1', 2)).rejects.toBeInstanceOf(BadRequestException);
		});
	});
});
