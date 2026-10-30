import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
import { GenerateRoguelikeMapUseCase } from '../src/modules/rooms/application/use-cases/generate-roguelike-map.use-case';
import { RoguelikeBattleUseCase } from '../src/modules/rooms/application/use-cases/roguelike-battle.use-case';
import { UserMapRepository } from '../src/modules/rooms/domain/repositories/user-map.repository';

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
		pokemon: { id: 1, name: 'bulbasaur', types: ['grass'], stats },
	};
}

describe('roguelike server-authoritative battles', () => {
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
			player: { userPokemonId: player.id, currentHp: 12, maxHp: 12 },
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
			findByUserId: jest.fn().mockResolvedValue({ activeBattleData: state }),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			findParty: jest.fn().mockResolvedValue([player]),
			updateBattle: jest.fn().mockResolvedValue(true),
		};
		const pokemonRepository = {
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
		);
		expect(userMapRepository.updateBattle.mock.calls[0][4]).toBe(response.player.currentHp);
		expect(response.player.currentHp).toBeGreaterThan(0);
		expect(response.player.currentHp).toBeLessThanOrEqual(player.currentHp);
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
			findByUserId: jest.fn().mockResolvedValue({ activeBattleData: state }),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
		};
		const pokemonRepository = {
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
