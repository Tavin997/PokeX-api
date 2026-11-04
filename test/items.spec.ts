import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PrismaItemsRepository } from '../src/modules/items/infrastructure/repositories/prisma-items.repository';
import { PrismaItemMarketRepository } from '../src/modules/market/infrastructure/repositories/prisma-item-market.repository';
import { InsufficientCoinsError, ItemNotInBagError } from '../src/modules/market/domain/errors/market.errors';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
import { RoguelikeBattleUseCase } from '../src/modules/rooms/application/use-cases/roguelike-battle.use-case';
import { UserMapRepository } from '../src/modules/rooms/domain/repositories/user-map.repository';

const stones = {
	thunder: { id: 83, name: 'thunder-stone', displayName: 'Pedra do Trovão', effect: { kind: 'EVOLUTION_STONE' } },
	tm24: { id: 312, name: 'tm24', displayName: 'TM24 thunderbolt', effect: { kind: 'TEACH_MOVE', moveId: 85, reusable: false } },
	hm03: { id: 339, name: 'hm03', displayName: 'HM03 surf', effect: { kind: 'TEACH_MOVE', moveId: 57, reusable: true } },
	leftovers: { id: 211, name: 'leftovers', displayName: 'Restos', effect: { kind: 'HELD', held: 'LEFTOVERS' } },
	potion: { id: 17, name: 'potion', displayName: 'Poção', effect: { kind: 'HEAL_HP', amount: 20 } },
};

function prismaWith(transaction: Record<string, unknown>) {
	return {
		provide: PrismaService,
		useValue: { $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction) },
	};
}

describe('bag items', () => {
	function createRepository(item: { id: number; effect: unknown }, pokemon: Record<string, unknown>, extra: Record<string, unknown> = {}) {
		const updateMany = jest.fn().mockResolvedValue({ count: 1 });
		const updatePokemon = jest.fn().mockResolvedValue({});
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userItem: {
				findUnique: jest.fn().mockResolvedValue({ quantity: 1, item }),
				updateMany,
				deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
				upsert: jest.fn().mockResolvedValue({}),
			},
			userPokemon: {
				findFirst: jest.fn().mockResolvedValue(pokemon),
				findUniqueOrThrow: jest.fn().mockResolvedValue(pokemon),
				update: updatePokemon,
			},
			userMapProgress: { findFirst: jest.fn().mockResolvedValue(null) },
			pokemonEvolution: { findMany: jest.fn().mockResolvedValue([{ fromPokemonId: 25, toPokemonId: 26, itemId: 83 }]) },
			pokemon: {
				findMany: jest.fn().mockResolvedValue([
					{ id: 25, name: 'pikachu', frontSpriteUrl: null, backSpriteUrl: null, types: ['electric'], stats: [{ name: 'hp', baseStat: 35 }] },
					{ id: 26, name: 'raichu', frontSpriteUrl: null, backSpriteUrl: null, types: ['electric'], stats: [{ name: 'hp', baseStat: 60 }] },
				]),
			},
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
			pokemonLearnset: {
				findMany: jest.fn().mockResolvedValue([]),
				findFirst: jest.fn().mockResolvedValue({ moveId: 85 }),
			},
			move: { findMany: jest.fn().mockResolvedValue([{ id: 85, name: 'thunderbolt' }, { id: 57, name: 'surf' }]) },
			item: { findUnique: jest.fn().mockResolvedValue(item) },
			...extra,
		};
		return Test.createTestingModule({ providers: [PrismaItemsRepository, prismaWith(transaction)] })
			.compile()
			.then((moduleRef) => ({ repository: moduleRef.get(PrismaItemsRepository), transaction, updateMany, updatePokemon }));
	}

	const pikachu = {
		id: 'pikachu-1',
		userId: 'ash',
		pokemonId: 25,
		level: 20,
		experience: 8000,
		currentHp: 40,
		campaignStatus: null,
		moveIds: [84, 45],
		knownMoveIds: [84, 45],
		heldItemId: null,
		pokemon: { stats: [{ name: 'hp', baseStat: 35 }] },
	};

	it('evolves a Pokémon with its stone and spends the stone', async () => {
		const { repository, updateMany, updatePokemon } = await createRepository(stones.thunder, pikachu);

		const result = await repository.useItem('ash', 83, 'pikachu-1');

		expect(result).toMatchObject({ status: 'USED', evolutions: [{ from: { id: 25 }, to: { id: 26 }, level: 20 }] });
		expect(updatePokemon).toHaveBeenCalledWith({
			where: { id: 'pikachu-1' },
			data: expect.objectContaining({ pokemonId: 26, moveIds: [84, 45] }),
		});
		expect(updateMany).toHaveBeenCalledWith({
			where: { userId: 'ash', itemId: 83, quantity: { gte: 1 } },
			data: { quantity: { decrement: 1 } },
		});
	});

	it('refuses a stone on a Pokémon it does not evolve', async () => {
		const { repository, updateMany } = await createRepository(stones.thunder, { ...pikachu, pokemonId: 1 });

		await expect(repository.useItem('ash', 83, 'pikachu-1')).resolves.toEqual({ status: 'NOT_COMPATIBLE' });
		expect(updateMany).not.toHaveBeenCalled();
	});

	it('teaches a TM move into a free slot (spent) and keeps the HM', async () => {
		const tm = await createRepository(stones.tm24, pikachu);
		await expect(tm.repository.useItem('ash', 312, 'pikachu-1')).resolves.toMatchObject({
			status: 'USED',
			learnedMoves: [{ userPokemonId: 'pikachu-1', moveId: 85, moveName: 'thunderbolt', equipped: true }],
		});
		expect(tm.updatePokemon).toHaveBeenCalledWith({
			where: { id: 'pikachu-1' },
			data: { moveIds: [84, 45, 85], knownMoveIds: [84, 45, 85] },
		});
		expect(tm.updateMany).toHaveBeenCalled();

		const hm = await createRepository(stones.hm03, pikachu, {
			pokemonLearnset: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue({ moveId: 57 }) },
		});
		await expect(hm.repository.useItem('ash', 339, 'pikachu-1')).resolves.toMatchObject({ status: 'USED' });
		expect(hm.updateMany).not.toHaveBeenCalled();
	});

	it('refuses a TM the Pokémon cannot learn or already knows', async () => {
		const cannot = await createRepository(stones.tm24, pikachu, {
			pokemonLearnset: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
		});
		await expect(cannot.repository.useItem('ash', 312, 'pikachu-1')).resolves.toEqual({ status: 'NOT_COMPATIBLE' });

		const known = await createRepository(stones.tm24, { ...pikachu, knownMoveIds: [84, 45, 85] });
		await expect(known.repository.useItem('ash', 312, 'pikachu-1')).resolves.toEqual({ status: 'ALREADY_KNOWN' });
	});

	it('uses a Potion only when it heals, and never during a battle', async () => {
		// Level 20 Pikachu: 44 HP at most, so the Potion heals all 20.
		const hurt = await createRepository(stones.potion, { ...pikachu, currentHp: 5 });
		await expect(hurt.repository.useItem('ash', 17, 'pikachu-1')).resolves.toMatchObject({ status: 'USED' });
		expect(hurt.updatePokemon).toHaveBeenCalledWith({
			where: { id: 'pikachu-1' },
			data: { currentHp: 25, campaignStatus: null, campaignSleepTurns: null },
		});

		const healthy = await createRepository(stones.potion, { ...pikachu, currentHp: null });
		await expect(healthy.repository.useItem('ash', 17, 'pikachu-1')).resolves.toEqual({ status: 'NO_EFFECT' });

		const inBattle = await createRepository(stones.potion, pikachu, {
			userMapProgress: { findFirst: jest.fn().mockResolvedValue({ id: 'progress' }) },
		});
		await expect(inBattle.repository.useItem('ash', 17, 'pikachu-1')).resolves.toEqual({ status: 'BATTLE_IN_PROGRESS' });
	});

	it('gives a held item from the bag and returns the previous one', async () => {
		const { repository, transaction, updateMany } = await createRepository(
			stones.leftovers,
			{ ...pikachu, heldItemId: 17 },
			{ userPokemon: { findFirst: jest.fn().mockResolvedValue({ ...pikachu, heldItemId: 17 }), update: jest.fn().mockResolvedValue({ id: 'pikachu-1', heldItem: stones.leftovers }) } },
		);

		await expect(repository.setHeldItem('ash', 'pikachu-1', 211)).resolves.toMatchObject({ status: 'UPDATED' });
		expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'ash', itemId: 211, quantity: { gte: 1 } } }));
		expect(transaction.userItem.upsert).toHaveBeenCalledWith({
			where: { userId_itemId: { userId: 'ash', itemId: 17 } },
			create: { userId: 'ash', itemId: 17, quantity: 1 },
			update: { quantity: { increment: 1 } },
		});
	});
});

describe('item market', () => {
	function createRepository(transaction: Record<string, unknown>) {
		return Test.createTestingModule({ providers: [PrismaItemMarketRepository, prismaWith(transaction)] })
			.compile()
			.then((moduleRef) => moduleRef.get(PrismaItemMarketRepository));
	}

	it('sells shop items at the fixed price and refuses without enough coins', async () => {
		const upsert = jest.fn().mockResolvedValue({});
		const update = jest.fn().mockResolvedValue({ coins: 55 });
		const repository = await createRepository({
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'ash', coins: 100 }]),
			item: { findUnique: jest.fn().mockResolvedValue({ id: 17, price: 15 }) },
			user: { update },
			userItem: { upsert, findUniqueOrThrow: jest.fn().mockResolvedValue({ quantity: 5 }) },
		});

		await expect(repository.buyShopItem('ash', 17, 3)).resolves.toMatchObject({ coins: 55, quantity: 5 });
		expect(update).toHaveBeenCalledWith({ where: { id: 'ash' }, data: { coins: { decrement: 45 } }, select: { coins: true } });
		expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { quantity: { increment: 3 } } }));
		await expect(repository.buyShopItem('ash', 17, 7)).rejects.toBeInstanceOf(InsufficientCoinsError);
	});

	it('takes the lot out of the bag while it is on sale', async () => {
		const create = jest.fn().mockResolvedValue({ id: 'listing-1' });
		const updateMany = jest.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
		const repository = await createRepository({
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'ash', coins: 0 }]),
			userItem: { updateMany, deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
			itemListing: { create },
		});

		await repository.createItemListing('ash', 17, 3, 40);
		expect(updateMany).toHaveBeenCalledWith({
			where: { userId: 'ash', itemId: 17, quantity: { gte: 3 } },
			data: { quantity: { decrement: 3 } },
		});
		expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: { sellerId: 'ash', itemId: 17, quantity: 3, price: 40 } }));
		await expect(repository.createItemListing('ash', 17, 3, 40)).rejects.toBeInstanceOf(ItemNotInBagError);
	});

	it('moves the coins and the lot when a trainer buys it', async () => {
		const userUpdate = jest.fn().mockResolvedValue({ coins: 60 });
		const upsert = jest.fn().mockResolvedValue({});
		const repository = await createRepository({
			$queryRaw: jest.fn()
				.mockResolvedValueOnce([{ id: 'listing-1' }])
				.mockResolvedValueOnce([{ id: 'ash', coins: 0 }])
				.mockResolvedValueOnce([{ id: 'misty', coins: 100 }]),
			itemListing: {
				findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'listing-1', sellerId: 'ash', itemId: 17, quantity: 3, price: 40, status: 'OPEN' }),
				update: jest.fn().mockResolvedValue({ id: 'listing-1', status: 'SOLD' }),
			},
			user: { update: userUpdate },
			userItem: { upsert },
		});

		await expect(repository.buyItemListing('listing-1', 'misty')).resolves.toMatchObject({ coins: 60 });
		expect(userUpdate).toHaveBeenCalledWith({ where: { id: 'misty' }, data: { coins: { decrement: 40 } }, select: { coins: true } });
		expect(userUpdate).toHaveBeenCalledWith({ where: { id: 'ash' }, data: { coins: { increment: 40 } } });
		expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { userId: 'misty', itemId: 17, quantity: 3 } }));
	});
});

describe('items in campaign battles', () => {
	const stats = [
		{ name: 'hp', baseStat: 50 },
		{ name: 'attack', baseStat: 50 },
		{ name: 'defense', baseStat: 50 },
		{ name: 'special-attack', baseStat: 50 },
		{ name: 'special-defense', baseStat: 50 },
		{ name: 'speed', baseStat: 50 },
	];
	const tackle = { id: 33, name: 'tackle', power: 40, accuracy: 100, pp: 35, type: 'normal', damageClass: 'physical', effect: {} };
	const species = (id: number) => ({
		id,
		name: `pokemon-${id}`,
		rarity: 'COMMON',
		frontSpriteUrl: null,
		backSpriteUrl: null,
		baseExperience: 50,
		types: ['normal'],
		stats,
		learnset: [{ level: 1, moveId: 33, move: tackle }],
	});
	const member = (id: string, currentHp: number) => ({
		id,
		userId: 'ash',
		pokemonId: 1,
		inParty: true,
		partySlot: 1,
		level: 20,
		experience: 8000,
		currentHp,
		campaignStatus: null,
		campaignSleepTurns: null,
		moveIds: [33],
		knownMoveIds: [33],
		heldItem: null,
		pokemon: { id: 1, name: id, types: ['normal'], stats },
		battleStats: { hp: 55, attack: 25, defense: 25, 'special-attack': 25, 'special-defense': 25, speed: 25 },
	});
	const map = {
		mapId: 'map-1',
		startNodeId: 'start',
		bossNodeId: 'boss',
		floors: [
			{ index: 0, nodes: [{ id: 'start', type: 'START', x: 50, nextNodeIds: ['battle'] }] },
			{ index: 20, nodes: [{ id: 'battle', type: 'BATTLE', x: 50, nextNodeIds: ['boss'] }] },
			{ index: 21, nodes: [{ id: 'boss', type: 'BOSS', x: 50, nextNodeIds: [] }] },
		],
	};

	function createUseCase(item: { id: number; name: string; displayName: string; effect: unknown } | null, party = [member('active', 20), member('bench', 0)]) {
		const updateBattle = jest.fn().mockResolvedValue({ evolutions: [], learnedMoves: [] });
		const userMapRepository = {
			findBallCounts: jest.fn().mockResolvedValue({ pokeBalls: 2, greatBalls: 0, ultraBalls: 0, masterBalls: 0 }),
			findByUserId: jest.fn().mockResolvedValue({
				mapData: map,
				currentNodeId: 'battle',
				perks: {},
				activeBattleData: {
					status: 'ACTIVE',
					turn: 2,
					playerUserPokemonId: 'active',
					enemyPokemonId: 19,
					enemyLevel: 20,
					enemyCurrentHp: 50,
					enemyMaxHp: 55,
					playerMovePp: { '33': 35 },
					enemyMovePp: { '33': 35 },
				},
			}),
			findPartyPokemon: jest.fn().mockResolvedValue(party[0]),
			findParty: jest.fn().mockResolvedValue(party),
			findBagItem: jest.fn().mockResolvedValue(item ? { item, quantity: 1 } : null),
			updateBattle,
		};
		const pokemonRepository = {
			findMoveCatalog: jest.fn().mockResolvedValue([]),
			findMoves: jest.fn().mockResolvedValue([tackle]),
			findBattleEncounterById: jest.fn().mockImplementation((id: number) => Promise.resolve(species(id))),
		};
		return {
			updateBattle,
			useCase: new RoguelikeBattleUseCase(
				userMapRepository as unknown as UserMapRepository,
				pokemonRepository as unknown as PokemonRepository,
			),
		};
	}

	it('spends the turn on a Potion: the Pokémon heals first and the wild one still attacks', async () => {
		const { useCase, updateBattle } = createUseCase(stones.potion);

		const response = await useCase.useItem('ash', 17, null, null);

		expect(response.events[0]).toEqual({ type: 'ITEM', side: 'PLAYER', itemName: 'potion', displayName: 'Poção', targetName: 'active' });
		expect(response.events[1]).toMatchObject({ type: 'HEAL', side: 'PLAYER', amount: 20, source: 'ITEM' });
		expect(response.events).toContainEqual(expect.objectContaining({ type: 'MOVE', side: 'ENEMY' }));
		expect(response.events).not.toContainEqual(expect.objectContaining({ type: 'MOVE', side: 'PLAYER' }));
		expect(updateBattle.mock.calls[0][9]).toEqual({ itemId: 17 });
	});

	it('revives a fainted party Pokémon with the Revive', async () => {
		const revive = { id: 28, name: 'revive', displayName: 'Reviver', effect: { kind: 'REVIVE', fraction: 0.5 } };
		const { useCase, updateBattle } = createUseCase(revive);

		await useCase.useItem('ash', 28, 'bench', null);

		expect(updateBattle.mock.calls[0][9]).toEqual({
			itemId: 28,
			target: { userPokemonId: 'bench', currentHp: 27, status: null },
		});
	});

	it('refuses items that do nothing, balls and items not in the bag', async () => {
		const healthy = createUseCase(stones.potion, [member('active', 55)]);
		await expect(healthy.useCase.useItem('ash', 17, null, null)).rejects.toBeInstanceOf(BadRequestException);

		const ball = createUseCase({ id: 4, name: 'poke-ball', displayName: 'Poké Bola', effect: { kind: 'BALL', bonus: 0 } });
		await expect(ball.useCase.useItem('ash', 4, null, null)).rejects.toThrow('As Poké Bolas são lançadas depois de vencer a batalha');

		const none = createUseCase(null);
		await expect(none.useCase.useItem('ash', 17, null, null)).rejects.toThrow('Você não tem esse item');
		expect(none.updateBattle).not.toHaveBeenCalled();
	});
});
