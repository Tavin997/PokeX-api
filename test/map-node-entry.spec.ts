import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
import { EnterMapNodeUseCase } from '../src/modules/rooms/application/use-cases/enter-map-node.use-case';
import { GenerateRoguelikeMapUseCase } from '../src/modules/rooms/application/use-cases/generate-roguelike-map.use-case';
import { UserMapRepository } from '../src/modules/rooms/domain/repositories/user-map.repository';

const encounterPokemon = {
	id: 25,
	name: 'pikachu',
	rarity: 'COMMON',
	frontSpriteUrl: 'front.png',
	backSpriteUrl: 'back.png',
	types: ['electric'],
	stats: [],
	// Learned at level 1, so a wild one of any level uses all four.
	learnset: Array.from({ length: 4 }, (_, index) => ({
		level: 1,
		moveId: 84 + index,
		move: {
			id: 84 + index,
			name: `thunder-move-${index + 1}`,
			power: 40,
			accuracy: 100,
			pp: 30,
			type: 'electric',
			damageClass: 'special',
			effect: {},
		},
	})),
};

describe('entering roguelike map nodes', () => {
	const map = new GenerateRoguelikeMapUseCase().execute();
	const startNode = map.floors[0].nodes[0];
	const battleNode = map.floors[1].nodes[0];

	function createUseCase(
		mapProgress: {
			currentNodeId: string | null;
			visitedNodeIds: string[];
			activeEncounterPokemonId: number | null;
			activeEncounterLevel?: number | null;
			activeBattleData?: null;
		} | null,
		party: Array<{ currentHp: number | null; level: number }> = [{ currentHp: 10, level: 5 }],
	) {
		const userMapRepository = {
			findByUserId: jest.fn().mockResolvedValue(
				mapProgress === null
				? null
				: { activeBattleData: null, activeEncounterLevel: null, ...mapProgress, mapData: map },
			),
			startProgress: jest.fn().mockResolvedValue(true),
			advanceProgress: jest.fn().mockResolvedValue(true),
			findParty: jest.fn().mockResolvedValue(party),
		};
		const pokemonRepository = {
			findEncounterCandidates: jest.fn().mockResolvedValue([
				{ id: 25, types: ['rock'], rarity: 'COMMON' },
				{ id: 150, types: ['rock'], rarity: 'LEGENDARY' },
				{ id: 74, types: ['ground'], rarity: 'COMMON' },
			]),
			findBattleEncounterById: jest.fn().mockResolvedValue(encounterPokemon),
		};

		return Test.createTestingModule({
			providers: [
				EnterMapNodeUseCase,
				{ provide: UserMapRepository, useValue: userMapRepository },
				{ provide: PokemonRepository, useValue: pokemonRepository },
			],
		}).compile().then((module) => ({
			useCase: module.get(EnterMapNodeUseCase),
			userMapRepository,
			pokemonRepository,
			close: () => module.close(),
		}));
	}

	it('starts each user journey at the map start node', async () => {
		const context = await createUseCase({
			currentNodeId: null,
			visitedNodeIds: [],
			activeEncounterPokemonId: null,
		});

		await expect(
			context.useCase.execute('user-1', startNode.id),
		).resolves.toEqual({
			mapId: map.mapId,
			node: startNode,
			encounter: null,
			shop: null,
		});
		expect(context.userMapRepository.startProgress).toHaveBeenCalledWith(
			'user-1',
			startNode.id,
		);
		await context.close();
	});

	it('returns a random Pokémon with its move data when entering a battle node', async () => {
		const context = await createUseCase({
			currentNodeId: startNode.id,
			visitedNodeIds: [startNode.id],
			activeEncounterPokemonId: null,
		});

		const result = await context.useCase.execute('user-1', battleNode.id);

		expect(result.node).toEqual(battleNode);
		expect(context.pokemonRepository.findBattleEncounterById).toHaveBeenCalledWith(25);
		expect(result.encounter).toMatchObject({
			id: 25,
			name: 'pikachu',
			rarity: 'COMMON',
			frontSpriteUrl: 'front.png',
			backSpriteUrl: 'back.png',
			types: ['electric'],
			stats: [],
			// The first floor of Brock's gym starts the band at level 3.
			level: 3,
		});
		expect(result.encounter?.moves).toEqual(
			expect.arrayContaining([
				{
					id: 84,
					name: 'thunder-move-1',
					power: 40,
					accuracy: 100,
					pp: 30,
					type: 'electric',
					damageClass: 'special',
				},
			]),
		);
		expect(result.encounter?.moves).toHaveLength(4);
		expect(context.userMapRepository.advanceProgress).toHaveBeenCalledWith(
			'user-1',
			startNode.id,
			battleNode.id,
			[startNode.id, battleNode.id],
			25,
			false,
			{ shopOffer: null, encounterLevel: 3 },
		);
		await context.close();
	});

	it('rejects nodes that are not connected to the user current position', async () => {
		const context = await createUseCase({
			currentNodeId: startNode.id,
			visitedNodeIds: [startNode.id],
			activeEncounterPokemonId: null,
		});
		const disconnectedNode = map.floors[2].nodes[0];

		await expect(
			context.useCase.execute('user-1', disconnectedNode.id),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(context.pokemonRepository.findEncounterCandidates).not.toHaveBeenCalled();
		expect(context.userMapRepository.advanceProgress).not.toHaveBeenCalled();
		await context.close();
	});

	it('returns the saved encounter again when the current battle node is re-entered', async () => {
		const context = await createUseCase({
			currentNodeId: battleNode.id,
			visitedNodeIds: [startNode.id, battleNode.id],
			activeEncounterPokemonId: encounterPokemon.id,
			activeEncounterLevel: 9,
		});

		const result = await context.useCase.execute('user-1', battleNode.id);

		expect(result.encounter).toMatchObject({ id: encounterPokemon.id, level: 9 });
		expect(context.pokemonRepository.findEncounterCandidates).not.toHaveBeenCalled();
		expect(context.pokemonRepository.findBattleEncounterById).toHaveBeenCalledWith(
			encounterPokemon.id,
		);
		await context.close();
	});

	it('does not let a defeated party advance to another node', async () => {
		const context = await createUseCase(
			{
				currentNodeId: startNode.id,
				visitedNodeIds: [startNode.id],
				activeEncounterPokemonId: null,
			},
			[{ currentHp: 0, level: 5 }, { currentHp: 0, level: 5 }],
		);

		await expect(
			context.useCase.execute('user-1', battleNode.id),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(context.userMapRepository.findParty).toHaveBeenCalledWith('user-1');
		expect(context.pokemonRepository.findEncounterCandidates).not.toHaveBeenCalled();
		expect(context.userMapRepository.advanceProgress).not.toHaveBeenCalled();
		await context.close();
	});
});
