import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
import { ChooseShopPerkUseCase } from '../src/modules/rooms/application/use-cases/choose-shop-perk.use-case';
import { EnterMapNodeUseCase } from '../src/modules/rooms/application/use-cases/enter-map-node.use-case';
import { RoguelikeBattleUseCase } from '../src/modules/rooms/application/use-cases/roguelike-battle.use-case';
import { UserMapRepository } from '../src/modules/rooms/domain/repositories/user-map.repository';
import { PrismaUserMapRepository } from '../src/modules/rooms/infrastructure/repositories/prisma-user-map.repository';

const map = {
	mapId: 'map-1',
	startNodeId: 'start',
	bossNodeId: 'boss',
	floors: [
		{ index: 0, nodes: [{ id: 'start', type: 'START', x: 50, nextNodeIds: ['shop', 'wild'] }] },
		{
			index: 1,
			nodes: [
				{ id: 'shop', type: 'SHOP', x: 30, nextNodeIds: ['boss'] },
				{ id: 'wild', type: 'EVENT', x: 70, nextNodeIds: ['boss'] },
			],
		},
		{ index: 2, nodes: [{ id: 'boss', type: 'BOSS', x: 50, nextNodeIds: [] }] },
	],
};

const learnset = Array.from({ length: 4 }, (_, index) => ({
	level: 1,
	moveId: 100 + index,
	move: { id: 100 + index, name: `move-${index}`, power: 40, accuracy: 100, pp: 10, type: 'normal', damageClass: 'physical', effect: {} },
}));

function wildPokemon(id: number) {
	return { id, name: `pokemon-${id}`, rarity: 'COMMON', frontSpriteUrl: null, backSpriteUrl: null, types: ['normal'], stats: [], learnset };
}

describe('campaign shop', () => {
	function createEnterUseCase(perks: Record<string, unknown> = {}) {
		const userMapRepository = {
			findByUserId: jest.fn().mockResolvedValue({
				mapData: map,
				currentNodeId: 'start',
				visitedNodeIds: ['start'],
				activeEncounterPokemonId: null,
				activeBattleData: null,
				shopOffer: null,
				perks,
			}),
			findParty: jest.fn().mockResolvedValue([{ currentHp: 10, level: 5 }]),
			advanceProgress: jest.fn().mockResolvedValue(true),
		};
		const pokemonRepository = {
			findEncounterCandidates: jest.fn().mockResolvedValue([{ id: 16, types: ['normal', 'flying'], rarity: 'COMMON' }]),
			findBattleEncounterById: jest.fn().mockResolvedValue(wildPokemon(16)),
		};
		return {
			userMapRepository,
			useCase: new EnterMapNodeUseCase(
				userMapRepository as unknown as UserMapRepository,
				pokemonRepository as unknown as PokemonRepository,
			),
		};
	}

	it('draws three perks when the player enters a shop and saves the offer', async () => {
		const { useCase, userMapRepository } = createEnterUseCase();

		const response = await useCase.execute('user-1', 'shop');

		expect(response.encounter).toBeNull();
		expect(response.shop?.options).toHaveLength(3);
		expect(response.shop?.chosen).toBeNull();
		expect(userMapRepository.advanceProgress.mock.calls[0][6]).toEqual({
			shopOffer: { nodeId: 'shop', options: response.shop?.options, chosen: null },
		});
	});

	it('spends one Rare Incense encounter on each wild Pokémon', async () => {
		const { useCase, userMapRepository } = createEnterUseCase({ luckyEgg: true, rareIncenseEncounters: 1 });

		await useCase.execute('user-1', 'wild');

		expect(userMapRepository.advanceProgress.mock.calls[0][6]).toEqual({
			shopOffer: null,
			perks: { luckyEgg: true },
			encounterLevel: 3,
		});
	});

	function createRepository(progress: Record<string, unknown>, extra: Record<string, unknown> = {}) {
		const update = jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...progress, ...data }));
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: { findUnique: jest.fn().mockResolvedValue(progress), update },
			...extra,
		};
		return Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: { $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction) },
				},
			],
		}).compile().then((moduleRef) => ({
			repository: moduleRef.get(PrismaUserMapRepository),
			transaction,
			update,
			close: () => moduleRef.close(),
		}));
	}

	const openShop = (options: string[], chosen: string | null = null) => ({
		currentNodeId: 'shop',
		activeBattleData: null,
		expiresAt: new Date(Date.now() + 60_000),
		perks: { leftovers: true },
		shopOffer: { nodeId: 'shop', options, chosen },
	});

	it('applies the chosen perk once and records the choice', async () => {
		const { repository, update, close } = await createRepository(openShop(['POKE_BALLS', 'LUCKY_EGG', 'REVIVE']));

		await expect(repository.choosePerk('user-1', 'shop', 'LUCKY_EGG', null)).resolves.toMatchObject({ status: 'APPLIED' });
		expect(update).toHaveBeenCalledWith({
			where: { userId: 'user-1' },
			data: {
				shopOffer: { nodeId: 'shop', options: ['POKE_BALLS', 'LUCKY_EGG', 'REVIVE'], chosen: 'LUCKY_EGG' },
				perks: { leftovers: true, luckyEgg: true },
			},
		});
		await close();
	});

	it('adds two Poké Balls and refuses a second choice or a perk not offered', async () => {
		const balls = await createRepository(openShop(['POKE_BALLS', 'GREAT_BALL', 'REVIVE']));
		await balls.repository.choosePerk('user-1', 'shop', 'POKE_BALLS', null);
		expect(balls.update.mock.calls[0][0].data.pokeBalls).toEqual({ increment: 2 });
		await balls.close();

		const chosen = await createRepository(openShop(['POKE_BALLS', 'GREAT_BALL', 'REVIVE'], 'REVIVE'));
		await expect(chosen.repository.choosePerk('user-1', 'shop', 'POKE_BALLS', null))
			.resolves.toEqual({ status: 'ALREADY_CHOSEN' });
		await expect(chosen.repository.choosePerk('user-1', 'wild', 'POKE_BALLS', null))
			.resolves.toEqual({ status: 'UNAVAILABLE' });
		await chosen.close();

		const notOffered = await createRepository(openShop(['POKE_BALLS', 'GREAT_BALL', 'REVIVE']));
		await expect(notOffered.repository.choosePerk('user-1', 'shop', 'MASTER_BALL', null))
			.resolves.toEqual({ status: 'NOT_OFFERED' });
		expect(notOffered.update).not.toHaveBeenCalled();
		await notOffered.close();
	});

	it('gives a party Pokémon two levels with the Rare Candy, evolving it on its drawn level', async () => {
		const updatePokemon = jest.fn().mockResolvedValue({});
		const species = (id: number, hp: number) => ({ id, name: `species-${id}`, frontSpriteUrl: null, backSpriteUrl: null, types: [], stats: [{ name: 'hp', baseStat: hp }] });
		const { repository, close } = await createRepository(openShop(['RARE_CANDY', 'GREAT_BALL', 'REVIVE']), {
			userPokemon: {
				findFirst: jest.fn().mockResolvedValue({
					id: 'charmander-1',
					pokemonId: 4,
					level: 15,
					experience: 3375,
					firstEvolutionLevel: 17,
					secondEvolutionLevel: 36,
					currentHp: 30,
					moveIds: [10, 45],
					knownMoveIds: [10, 45],
					pokemon: { stats: [{ name: 'hp', baseStat: 39 }] },
				}),
				update: updatePokemon,
			},
			pokemonEvolution: { findMany: jest.fn().mockResolvedValue([{ fromPokemonId: 4, toPokemonId: 5 }]) },
			pokemon: { findMany: jest.fn().mockResolvedValue([species(4, 39), species(5, 58)]) },
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
			// Charmeleon learns Ember (52) at 17.
			pokemonLearnset: { findMany: jest.fn().mockResolvedValue([{ pokemonId: 5, moveId: 52, level: 17 }]) },
			move: { findMany: jest.fn().mockResolvedValue([{ id: 52, name: 'ember' }]) },
		});

		await expect(repository.choosePerk('user-1', 'shop', 'RARE_CANDY', null)).resolves.toEqual({ status: 'POKEMON_REQUIRED' });
		const result = await repository.choosePerk('user-1', 'shop', 'RARE_CANDY', 'charmander-1');

		expect(result).toMatchObject({
			status: 'APPLIED',
			evolutions: [{ level: 17, from: { id: 4 }, to: { id: 5 } }],
			learnedMoves: [{ userPokemonId: 'charmander-1', moveId: 52, moveName: 'ember', equipped: true }],
		});
		expect(updatePokemon).toHaveBeenCalledWith({
			where: { id: 'charmander-1' },
			data: expect.objectContaining({ experience: 17 ** 3, level: 17, pokemonId: 5, moveIds: [10, 45, 52] }),
		});
		await close();
	});

	it('maps the choice errors to HTTP responses', async () => {
		const choosePerk = jest.fn().mockResolvedValue({ status: 'ALREADY_CHOSEN' });
		const moduleRef = await Test.createTestingModule({
			providers: [
				ChooseShopPerkUseCase,
				{
					provide: UserMapRepository,
					useValue: { findByUserId: jest.fn().mockResolvedValue({ currentNodeId: 'shop' }), choosePerk },
				},
			],
		}).compile();

		await expect(moduleRef.get(ChooseShopPerkUseCase).execute('user-1', 'REVIVE', null))
			.rejects.toThrow('Você já escolheu uma vantagem nesta loja');
		expect(choosePerk).toHaveBeenCalledWith('user-1', 'shop', 'REVIVE', null);
		await moduleRef.close();
	});
});

describe('shop perks in campaign battles', () => {
	const stats = [
		{ name: 'hp', baseStat: 50 },
		{ name: 'attack', baseStat: 100 },
		{ name: 'defense', baseStat: 50 },
		{ name: 'special-attack', baseStat: 100 },
		{ name: 'special-defense', baseStat: 50 },
		{ name: 'speed', baseStat: 250 },
	];
	const battleMoves = Array.from({ length: 4 }, (_, index) => ({
		level: 1,
		moveId: 101 + index,
		move: { id: 101 + index, name: `move-${index}`, power: 500, accuracy: 100, pp: 10, type: 'normal', damageClass: 'physical', effect: {} },
	}));
	// The wild Pokémon is slower, so the player's hit always lands first.
	const slowStats = stats.map((stat) => (stat.name === 'speed' ? { ...stat, baseStat: 10 } : stat));
	const species = (id: number, rarity = 'COMMON') => ({
		id,
		name: `pokemon-${id}`,
		rarity,
		frontSpriteUrl: null,
		backSpriteUrl: null,
		baseExperience: 50,
		types: ['normal'],
		stats: id === 1 ? stats : slowStats,
		learnset: battleMoves,
	});
	const player = {
		id: 'owned-1',
		userId: 'user-1',
		pokemonId: 1,
		inParty: true,
		partySlot: 1,
		level: 1,
		experience: 0,
		currentHp: 12,
		campaignStatus: null,
		campaignSleepTurns: null,
		moveIds: [101, 102, 103, 104],
		knownMoveIds: [101, 102, 103, 104],
		heldItem: null,
		pokemon: { id: 1, name: 'pokemon-1', types: ['normal'], stats },
		battleStats: { hp: 12, attack: 7, defense: 6, 'special-attack': 7, 'special-defense': 6, speed: 10 },
	};
	const battleMap = {
		mapId: 'map-1',
		startNodeId: 'start',
		bossNodeId: 'boss',
		floors: [
			{ index: 0, nodes: [{ id: 'start', type: 'START', x: 50, nextNodeIds: ['battle'] }] },
			{ index: 1, nodes: [{ id: 'battle', type: 'BATTLE', x: 50, nextNodeIds: ['boss'] }] },
			{ index: 2, nodes: [{ id: 'boss', type: 'BOSS', x: 50, nextNodeIds: [] }] },
		],
	};

	function createUseCase(progress: Record<string, unknown>) {
		const userMapRepository = {
			findBallCounts: jest.fn().mockResolvedValue({ pokeBalls: 2, greatBalls: 0, ultraBalls: 0, masterBalls: 0 }),
			findByUserId: jest.fn().mockResolvedValue({ mapData: battleMap, currentNodeId: 'battle', ...progress }),
			findPartyPokemon: jest.fn().mockResolvedValue(player),
			findParty: jest.fn().mockResolvedValue([player]),
			startBattle: jest.fn().mockResolvedValue(true),
			updateBattle: jest.fn().mockResolvedValue({ evolutions: [], learnedMoves: [] }),
			resolvePendingCapture: jest.fn().mockResolvedValue({
				status: 'FAILED',
				balls: { pokeBalls: 2, greatBalls: 0, ultraBalls: 0, masterBalls: 0 },
			}),
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findMoves: jest.fn((ids: number[]) => Promise.resolve(battleMoves.filter(({ move }) => ids.includes(move.id)).map(({ move }) => move))),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) => Promise.resolve(species(id, id === 150 ? 'LEGENDARY' : 'COMMON'))),
		};
		return {
			userMapRepository,
			useCase: new RoguelikeBattleUseCase(
				userMapRepository as unknown as UserMapRepository,
				pokemonRepository as unknown as PokemonRepository,
			),
		};
	}

	it('starts battles with Protein, Leftovers and Focus Band on the player side', async () => {
		const { useCase, userMapRepository } = createUseCase({
			activeEncounterPokemonId: 25,
			activeBattleData: null,
			perks: { protein: true, leftovers: true, focusBand: true },
		});

		await useCase.start('user-1', player.id);

		expect(userMapRepository.startBattle.mock.calls[0][1]).toMatchObject({
			playerVolatile: { stages: { attack: 1, 'special-attack': 1 } },
			playerSide: { leftovers: true, focusBand: true },
		});
	});

	it('gives 1.5× XP with the Lucky Egg and double coins with the Amulet Coin', async () => {
		const state = {
			status: 'ACTIVE',
			turn: 1,
			playerUserPokemonId: player.id,
			enemyPokemonId: 25,
			enemyLevel: 1,
			enemyCurrentHp: 1,
			enemyMaxHp: 12,
			playerMovePp: Object.fromEntries(battleMoves.map(({ move }) => [String(move.id), 10])),
			enemyMovePp: Object.fromEntries(battleMoves.map(({ move }) => [String(move.id), 10])),
		};
		const plain = createUseCase({ activeBattleData: state, pokeBalls: 2, perks: {} });
		const boosted = createUseCase({ activeBattleData: state, pokeBalls: 2, perks: { luckyEgg: true, amuletCoin: true } });

		const normal = await plain.useCase.turn('user-1', 101);
		const withPerks = await boosted.useCase.turn('user-1', 101);

		expect(normal.experienceAwarded[0].amount).toBe(14);
		expect(withPerks.experienceAwarded[0].amount).toBe(21);
		expect(normal.coinsAwarded).toBe(10);
		expect(withPerks.coinsAwarded).toBe(20);
	});

	it('throws the chosen ball: the Great Ball adds 15 points and the Master Ball never fails', async () => {
		const great = createUseCase({ pendingCapturePokemonId: 25 });
		const greatResponse = await great.useCase.captureAfterVictory('user-1', 'GREAT_BALL');
		expect(greatResponse.item).toBe('GREAT_BALL');
		expect(greatResponse.chance).toBeGreaterThanOrEqual(60);
		expect(greatResponse.chance).toBeLessThanOrEqual(75);
		expect(great.userMapRepository.resolvePendingCapture).toHaveBeenCalledWith('user-1', expect.any(Boolean), 25, 'GREAT_BALL');

		const master = createUseCase({ pendingCapturePokemonId: 25 });
		await master.useCase.captureAfterVictory('user-1', 'MASTER_BALL');
		expect(master.userMapRepository.resolvePendingCapture).toHaveBeenCalledWith('user-1', true, 25, 'MASTER_BALL');
	});

	it('does not let the Master Ball catch legendary Pokémon', async () => {
		const { useCase, userMapRepository } = createUseCase({ pendingCapturePokemonId: 150 });

		await expect(useCase.captureAfterVictory('user-1', 'MASTER_BALL')).rejects.toBeInstanceOf(BadRequestException);
		expect(userMapRepository.resolvePendingCapture).not.toHaveBeenCalled();
	});
});
