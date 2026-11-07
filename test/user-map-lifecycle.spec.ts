import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { AbandonUserMapUseCase } from '../src/modules/rooms/application/use-cases/abandon-user-map.use-case';
import { CompleteUserMapUseCase } from '../src/modules/rooms/application/use-cases/complete-user-map.use-case';
import { DefeatUserMapUseCase } from '../src/modules/rooms/application/use-cases/defeat-user-map.use-case';
import { CreateUserMapUseCase } from '../src/modules/rooms/application/use-cases/create-user-map.use-case';
import { GenerateRoguelikeMapUseCase } from '../src/modules/rooms/application/use-cases/generate-roguelike-map.use-case';
import { ListGymsUseCase } from '../src/modules/rooms/application/use-cases/list-gyms.use-case';
import { PrismaUserMapRepository } from '../src/modules/rooms/infrastructure/repositories/prisma-user-map.repository';
import { UserMapRepository } from '../src/modules/rooms/domain/repositories/user-map.repository';

const historyRow = {
	id: 'history-1',
	userId: 'user-1',
	mapId: 'map-1',
	gym: 1,
	result: 'VICTORY',
	partyData: [],
	summary: { coins: 110, battlesWon: 1, badge: 'Boulder', party: [], captures: [] },
	startedAt: new Date('2026-11-01T10:00:00Z'),
	finishedAt: new Date('2026-11-01T11:00:00Z'),
};
const historyEntry = {
	id: 'history-1',
	mapId: 'map-1',
	gym: 1,
	result: 'VICTORY',
	party: [],
	summary: historyRow.summary,
	startedAt: historyRow.startedAt,
	finishedAt: historyRow.finishedAt,
};

describe('campaign map lifecycle', () => {
	it('generates and stores a fresh map with a 24-hour expiration on every start', async () => {
		const map = new GenerateRoguelikeMapUseCase().execute();
		const createFresh = jest.fn().mockResolvedValue({});
		const findParty = jest.fn().mockResolvedValue([{ id: 'party-pokemon' }]);
		const restorePartyHealth = jest.fn().mockResolvedValue(undefined);
		const generator = { execute: jest.fn().mockReturnValue(map) };
		const moduleRef = await Test.createTestingModule({
			providers: [
				CreateUserMapUseCase,
				{ provide: GenerateRoguelikeMapUseCase, useValue: generator },
				{
					provide: UserMapRepository,
					useValue: { createFresh, findParty, restorePartyHealth },
				},
			],
		}).compile();
		const useCase = moduleRef.get(CreateUserMapUseCase);
		const before = Date.now();

		await expect(useCase.execute('user-1')).resolves.toEqual(map);
		await useCase.execute('user-1');

		expect(generator.execute).toHaveBeenCalledTimes(2);
		expect(restorePartyHealth).toHaveBeenCalledTimes(2);
		expect(createFresh).toHaveBeenCalledTimes(2);
		const [, savedMap, partyData, startedAt, expiresAt] = createFresh.mock.calls[0];
		expect(savedMap).toEqual(map);
		expect(partyData).toEqual([{ id: 'party-pokemon' }]);
		expect(startedAt.getTime()).toBeGreaterThanOrEqual(before);
		expect(expiresAt.getTime()).toBe(startedAt.getTime() + 24 * 60 * 60 * 1000);
		await moduleRef.close();
	});

	it('marks the active campaign as a victory when completed', async () => {
		const finishCampaign = jest.fn().mockResolvedValue({ status: 'FINISHED', history: historyRow });
		const moduleRef = await Test.createTestingModule({
			providers: [
				CompleteUserMapUseCase,
				{ provide: UserMapRepository, useValue: { finishCampaign } },
			],
		}).compile();

		await expect(
			moduleRef.get(CompleteUserMapUseCase).execute('user-1'),
		).resolves.toEqual(historyEntry);
		expect(finishCampaign).toHaveBeenCalledWith('user-1', 'VICTORY', expect.any(Date));
		await moduleRef.close();
	});

	it('rejects victory while the final boss is not defeated', async () => {
		const finishCampaign = jest.fn().mockResolvedValue({ status: 'NOT_COMPLETE' });
		const moduleRef = await Test.createTestingModule({
			providers: [
				CompleteUserMapUseCase,
				{ provide: UserMapRepository, useValue: { finishCampaign } },
			],
		}).compile();

		await expect(
			moduleRef.get(CompleteUserMapUseCase).execute('user-1'),
		).rejects.toBeInstanceOf(BadRequestException);
		await moduleRef.close();
	});

	it('marks the active campaign as abandoned when abandoned', async () => {
		const finishCampaign = jest.fn().mockResolvedValue({ status: 'FINISHED', history: historyRow });
		const moduleRef = await Test.createTestingModule({
			providers: [
				AbandonUserMapUseCase,
				{ provide: UserMapRepository, useValue: { finishCampaign } },
			],
		}).compile();

		await expect(
			moduleRef.get(AbandonUserMapUseCase).execute('user-1'),
		).resolves.toEqual(historyEntry);
		expect(finishCampaign).toHaveBeenCalledWith('user-1', 'ABANDONED', expect.any(Date));
		await moduleRef.close();
	});

	it('marks the active campaign as a defeat when the party is defeated', async () => {
		const finishCampaign = jest.fn().mockResolvedValue({ status: 'FINISHED', history: historyRow });
		const moduleRef = await Test.createTestingModule({
			providers: [
				DefeatUserMapUseCase,
				{ provide: UserMapRepository, useValue: { finishCampaign } },
			],
		}).compile();

		await expect(
			moduleRef.get(DefeatUserMapUseCase).execute('user-1'),
		).resolves.toEqual(historyEntry);
		expect(finishCampaign).toHaveBeenCalledWith('user-1', 'DEFEAT', expect.any(Date));
		await moduleRef.close();
	});

	it('rejects a defeat while the party still has Pokémon able to battle', async () => {
		const finishCampaign = jest.fn().mockResolvedValue({ status: 'NOT_DEFEATED' });
		const moduleRef = await Test.createTestingModule({
			providers: [
				DefeatUserMapUseCase,
				{ provide: UserMapRepository, useValue: { finishCampaign } },
			],
		}).compile();

		await expect(
			moduleRef.get(DefeatUserMapUseCase).execute('user-1'),
		).rejects.toBeInstanceOf(BadRequestException);
		await moduleRef.close();
	});

	it('only opens a gym after the previous gym badge was earned', async () => {
		const createFresh = jest.fn().mockResolvedValue({});
		const generator = new GenerateRoguelikeMapUseCase();
		const findBadges = jest.fn()
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([{ gym: 1, earnedAt: new Date() }]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				CreateUserMapUseCase,
				{ provide: GenerateRoguelikeMapUseCase, useValue: generator },
				{
					provide: UserMapRepository,
					useValue: {
						createFresh,
						findBadges,
						findParty: jest.fn().mockResolvedValue([{ id: 'party-pokemon' }]),
						restorePartyHealth: jest.fn().mockResolvedValue(undefined),
					},
				},
			],
		}).compile();
		const useCase = moduleRef.get(CreateUserMapUseCase);

		await expect(useCase.execute('user-1', 2)).rejects.toThrow('Vença o ginásio de Brock antes de desafiar Misty');
		expect(createFresh).not.toHaveBeenCalled();
		await expect(useCase.execute('user-1', 2)).resolves.toMatchObject({ gym: 2 });
		await expect(useCase.execute('user-1', 9)).rejects.toBeInstanceOf(BadRequestException);
		await moduleRef.close();
	});

	it('lists the gyms with their unlock state and badges', async () => {
		const earnedAt = new Date('2026-11-02T10:00:00.000Z');
		const moduleRef = await Test.createTestingModule({
			providers: [
				ListGymsUseCase,
				{
					provide: UserMapRepository,
					useValue: { findBadges: jest.fn().mockResolvedValue([{ gym: 1, earnedAt }]) },
				},
			],
		}).compile();

		const { gyms } = await moduleRef.get(ListGymsUseCase).execute('user-1');

		expect(gyms).toHaveLength(8);
		expect(gyms[0]).toMatchObject({
			number: 1,
			leader: 'Brock',
			type: 'rock',
			badge: 'Boulder',
			minimumBattles: 10,
			unlocked: true,
			completed: true,
			badgeEarnedAt: earnedAt,
		});
		expect(gyms[1]).toMatchObject({ leader: 'Misty', minimumBattles: 12, unlocked: true, completed: false });
		expect(gyms[2]).toMatchObject({ leader: 'Lt. Surge', unlocked: false });
		expect(gyms[7]).toMatchObject({ leader: 'Giovanni', type: 'ground', minimumBattles: 24 });
		await moduleRef.close();
	});

	it('requires a party before starting a campaign', async () => {
		const createFresh = jest.fn();
		const moduleRef = await Test.createTestingModule({
			providers: [
				CreateUserMapUseCase,
				GenerateRoguelikeMapUseCase,
				{
					provide: UserMapRepository,
					useValue: {
						createFresh,
						findParty: jest.fn().mockResolvedValue([]),
						restorePartyHealth: jest.fn().mockResolvedValue(undefined),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(CreateUserMapUseCase).execute('user-1'),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(createFresh).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('replaces map and progress state and stores the expiration timestamp', async () => {
		const upsert = jest.fn().mockResolvedValue({});
		const findUnique = jest.fn().mockResolvedValue(null);
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: { findUnique, upsert },
		};
		const prisma = {
			$transaction: jest.fn((callback: (tx: typeof transaction) => unknown) =>
				callback(transaction),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{ provide: PrismaService, useValue: prisma },
			],
		}).compile();
		const map = { mapId: 'new-map' };
		const party = [{ id: 'pokemon-1' }];
		const startedAt = new Date();
		const expiresAt = new Date(startedAt.getTime() + 24 * 60 * 60 * 1000);

		await moduleRef.get(PrismaUserMapRepository).createFresh(
			'user-1',
			map,
			party,
			startedAt,
			expiresAt,
		);

		expect(upsert).toHaveBeenCalledWith({
			where: { userId: 'user-1' },
			create: {
				userId: 'user-1',
				mapData: map,
				partyData: party,
				createdAt: startedAt,
				expiresAt,
				pokeBalls: 2,
			},
			update: {
				mapData: map,
				partyData: party,
				createdAt: startedAt,
				expiresAt,
				currentNodeId: null,
				visitedNodeIds: [],
				activeEncounterPokemonId: null,
				activeEncounterLevel: null,
				pendingCapturePokemonId: null,
				pendingCaptureLevel: null,
				activeBattleData: Prisma.DbNull,
				pokeBalls: 2,
				greatBalls: 0,
				masterBalls: 0,
				perks: {},
				shopOffer: Prisma.DbNull,
			},
		});
		await moduleRef.close();
	});

	it('records an active campaign as abandoned when a new map replaces it', async () => {
		const previousMap = {
			mapId: 'old-map',
			startNodeId: 'start',
			bossNodeId: 'boss',
			floors: [],
		};
		const existing = {
			mapData: previousMap,
			partyData: [{ id: 'previous-party-pokemon' }],
			createdAt: new Date(Date.now() - 60_000),
			expiresAt: new Date(Date.now() + 60_000),
		};
		const createHistory = jest.fn().mockResolvedValue({});
		const upsert = jest.fn().mockResolvedValue({});
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue(existing),
				upsert,
			},
			campaignHistory: { create: createHistory },
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await moduleRef.get(PrismaUserMapRepository).createFresh(
			'user-1',
			{ mapId: 'new-map' },
			[],
			new Date(),
			new Date(Date.now() + 24 * 60 * 60 * 1000),
		);

		expect(createHistory).toHaveBeenCalledWith({
			data: expect.objectContaining({
				userId: 'user-1',
				mapId: 'old-map',
				result: 'ABANDONED',
				partyData: existing.partyData,
				startedAt: existing.createdAt,
				finishedAt: expect.any(Date),
			}),
		});
		expect(upsert).toHaveBeenCalled();
		await moduleRef.close();
	});

	it('does not return expired campaigns', async () => {
		const findFirst = jest.fn().mockResolvedValue(null);
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: { userMapProgress: { findFirst } },
				},
			],
		}).compile();
		const repository = moduleRef.get(PrismaUserMapRepository);
		const before = Date.now();

		await expect(repository.findByUserId('user-1')).resolves.toBeNull();
		const readFilter = findFirst.mock.calls[0][0].where;
		expect(readFilter.userId).toBe('user-1');
		expect(readFilter.expiresAt.gt.getTime()).toBeGreaterThanOrEqual(before);
		await moduleRef.close();
	});

	it('records expired campaigns in history before removing them', async () => {
		const now = new Date();
		const expiresAt = new Date(now.getTime() - 1_000);
		const expired = {
			mapData: { mapId: 'expired-map' },
			partyData: [{ id: 'party-pokemon-1' }],
			createdAt: new Date(now.getTime() - 25 * 60 * 60 * 1000),
			expiresAt,
		};
		const createHistory = jest.fn().mockResolvedValue({});
		const deleteProgress = jest.fn().mockResolvedValue({});
		const updatePokemon = jest.fn().mockResolvedValue({});
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn()
					.mockResolvedValueOnce(expired)
					.mockResolvedValueOnce(null),
				delete: deleteProgress,
			},
			campaignHistory: { create: createHistory },
			userPokemon: {
				findMany: jest.fn().mockResolvedValue([
					{
						id: 'party-pokemon-1',
						level: 1,
						pokemon: { stats: [{ name: 'hp', baseStat: 45 }] },
					},
				]),
				update: updatePokemon,
			},
		};
		const findMany = jest.fn().mockResolvedValue([
			{ userId: 'user-1' },
			{ userId: 'user-2' },
		]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: {
						userMapProgress: { findMany },
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUserMapRepository).finishExpired(now),
		).resolves.toBe(1);
		expect(findMany).toHaveBeenCalledWith({
			where: { expiresAt: { lte: now } },
			select: { userId: true },
		});
		expect(createHistory).toHaveBeenCalledTimes(1);
		expect(createHistory).toHaveBeenCalledWith({
			data: {
				userId: 'user-1',
				mapId: 'expired-map',
				gym: 1,
				result: 'EXPIRED',
				partyData: expired.partyData,
				summary: { coins: 0, battlesWon: 0, badge: null, party: [], captures: [] },
				startedAt: expired.createdAt,
				finishedAt: expiresAt,
			},
		});
		expect(updatePokemon).toHaveBeenCalledWith({
			where: { id: 'party-pokemon-1' },
			data: { campaignStatus: null, campaignSleepTurns: null, currentHp: 11 },
		});
		expect(deleteProgress).toHaveBeenCalledTimes(1);
		expect(deleteProgress).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
		await moduleRef.close();
	});

	it('records an expired campaign as expired when a new map replaces it', async () => {
		const existing = {
			mapData: { mapId: 'old-map' },
			partyData: [],
			createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
			expiresAt: new Date(Date.now() - 60_000),
		};
		const createHistory = jest.fn().mockResolvedValue({});
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue(existing),
				upsert: jest.fn().mockResolvedValue({}),
			},
			campaignHistory: { create: createHistory },
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await moduleRef.get(PrismaUserMapRepository).createFresh(
			'user-1',
			{ mapId: 'new-map' },
			[],
			new Date(),
			new Date(Date.now() + 24 * 60 * 60 * 1000),
		);

		expect(createHistory).toHaveBeenCalledWith({
			data: expect.objectContaining({
				mapId: 'old-map',
				result: 'EXPIRED',
				finishedAt: existing.expiresAt,
			}),
		});
		await moduleRef.close();
	});

	it.each([
		{ party: [{ currentHp: 0 }, { currentHp: 5 }], expected: 'NOT_DEFEATED' },
		{ party: [{ currentHp: null }], expected: 'NOT_DEFEATED' },
		{ party: [{ currentHp: 0 }, { currentHp: 0 }], expected: 'FINISHED' },
	])('only records a defeat when no party Pokémon can battle ($expected)', async ({ party, expected }) => {
		const createHistory = jest.fn().mockResolvedValue({});
		const deleteProgress = jest.fn().mockResolvedValue({});
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					mapData: {
						mapId: 'map-1',
						startNodeId: 'start',
						bossNodeId: 'boss',
						floors: [],
					},
					partyData: [],
					currentNodeId: 'start',
					activeEncounterPokemonId: null,
					activeBattleData: null,
					createdAt: new Date(Date.now() - 60_000),
					expiresAt: new Date(Date.now() + 60_000),
				}),
				delete: deleteProgress,
			},
			campaignHistory: { create: createHistory },
			userPokemon: {
				findMany: jest.fn().mockImplementation(({ select }) =>
					Promise.resolve(select?.currentHp ? party : []),
				),
				update: jest.fn(),
			},
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUserMapRepository).finishCampaign('user-1', 'DEFEAT', new Date()),
		).resolves.toMatchObject({ status: expected });
		const finished = expected === 'FINISHED';
		expect(createHistory).toHaveBeenCalledTimes(finished ? 1 : 0);
		expect(deleteProgress).toHaveBeenCalledTimes(finished ? 1 : 0);
		await moduleRef.close();
	});

	it('restores all party Pokémon to max HP before a new campaign', async () => {
		const update = jest.fn().mockResolvedValue({});
		const transaction = {
			userPokemon: {
				findMany: jest.fn().mockResolvedValue([
					{
						id: 'fainted-pokemon',
						level: 1,
						pokemon: { stats: [{ name: 'hp', baseStat: 45 }] },
					},
					{
						id: 'healthy-pokemon',
						level: 5,
						pokemon: { stats: [{ name: 'hp', baseStat: 50 }] },
					},
				]),
				update,
			},
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await moduleRef.get(PrismaUserMapRepository).restorePartyHealth('user-1');

		expect(transaction.userPokemon.findMany).toHaveBeenCalledWith({
			where: { userId: 'user-1', inParty: true },
			include: { pokemon: { select: { stats: true } } },
		});
		expect(update).toHaveBeenNthCalledWith(1, {
			where: { id: 'fainted-pokemon' },
			data: { campaignStatus: null, campaignSleepTurns: null, currentHp: 11 },
		});
		expect(update).toHaveBeenNthCalledWith(2, {
			where: { id: 'healthy-pokemon' },
			data: { campaignStatus: null, campaignSleepTurns: null, currentHp: 20 },
		});
		await moduleRef.close();
	});

	it('stores the victory history with its party and removes the active campaign atomically', async () => {
		const map = {
			mapId: 'map-1',
			startNodeId: 'start',
			bossNodeId: 'boss',
			floors: [
				{ index: 0, nodes: [{ id: 'start', type: 'START', x: 50, nextNodeIds: [] }] },
				{ index: 1, nodes: [{ id: 'boss', type: 'BOSS', x: 50, nextNodeIds: [] }] },
			],
		};
		const party = [{ id: 'party-pokemon-1', level: 3 }];
		const progress = {
			mapData: map,
			partyData: party,
			coinsEarned: 60,
			battlesWon: 4,
			experienceData: { 'party-pokemon-1': 250 },
			capturedPokemonIds: ['captured-1'],
			currentNodeId: 'boss',
			activeEncounterPokemonId: null,
			activeBattleData: null,
			createdAt: new Date(Date.now() - 60_000),
			expiresAt: new Date(Date.now() + 60_000),
		};
		const create = jest.fn().mockResolvedValue({ id: 'history-1' });
		const deleteProgress = jest.fn().mockResolvedValue({});
		const updatePokemon = jest.fn().mockResolvedValue({});
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue(progress),
				delete: deleteProgress,
			},
			campaignHistory: { create },
			user: { update: jest.fn().mockResolvedValue({}) },
			gymBadge: { upsert: jest.fn().mockResolvedValue({}) },
			userPokemon: {
				// The summary reads the party and the captures by id; healing reads the party.
				findMany: jest.fn().mockImplementation(({ where }) => Promise.resolve(where.id
					? [
						{ id: 'party-pokemon-1', pokemonId: 74, level: 5, pokemon: { name: 'geodude', frontSpriteUrl: 'geodude.png' } },
						{ id: 'captured-1', pokemonId: 95, level: 8, pokemon: { name: 'onix', frontSpriteUrl: 'onix.png' } },
					]
					: [{ id: 'party-pokemon-1', level: 1, currentHp: null, pokemon: { stats: [{ name: 'hp', baseStat: 45 }] } }])),
				update: updatePokemon,
			},
		};
		const prisma = {
			$transaction: jest.fn((callback: (tx: typeof transaction) => unknown) =>
				callback(transaction),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{ provide: PrismaService, useValue: prisma },
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUserMapRepository).finishCampaign(
				'user-1',
				'VICTORY',
				new Date(),
			),
		).resolves.toEqual({ status: 'FINISHED', history: { id: 'history-1' } });
		expect(create).toHaveBeenCalledWith({
			data: {
				userId: 'user-1',
				mapId: 'map-1',
				gym: 1,
				result: 'VICTORY',
				partyData: party,
				summary: {
					coins: 160,
					battlesWon: 4,
					badge: 'Boulder',
					party: [{
						userPokemonId: 'party-pokemon-1',
						pokemonId: 74,
						name: 'geodude',
						frontSpriteUrl: 'geodude.png',
						levelBefore: 3,
						levelAfter: 5,
						experience: 250,
					}],
					captures: [{
						userPokemonId: 'captured-1',
						pokemonId: 95,
						name: 'onix',
						frontSpriteUrl: 'onix.png',
						level: 8,
					}],
				},
				startedAt: expect.any(Date),
				finishedAt: expect.any(Date),
			},
		});
		expect(deleteProgress).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
		expect(updatePokemon).toHaveBeenCalledWith({
			where: { id: 'party-pokemon-1' },
			data: { campaignStatus: null, campaignSleepTurns: null, currentHp: 11 },
		});
		expect(transaction.user.update).toHaveBeenCalledWith({
			where: { id: 'user-1' },
			data: { coins: { increment: 100 } },
		});
		expect(transaction.gymBadge.upsert).toHaveBeenCalledWith({
			where: { userId_gym: { userId: 'user-1', gym: 1 } },
			create: { userId: 'user-1', gym: 1 },
			update: {},
		});
		await moduleRef.close();
	});

	it('does not count a lost boss battle as a victory', async () => {
		const create = jest.fn();
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					mapData: {
						mapId: 'map-1',
						startNodeId: 'start',
						bossNodeId: 'boss',
						floors: [{ index: 1, nodes: [{ id: 'boss', type: 'BOSS', x: 50, nextNodeIds: [] }] }],
					},
					currentNodeId: 'boss',
					activeEncounterPokemonId: null,
					activeBattleData: null,
					expiresAt: new Date(Date.now() + 60_000),
				}),
			},
			userPokemon: { findMany: jest.fn().mockResolvedValue([{ currentHp: 0 }, { currentHp: 0 }]) },
			campaignHistory: { create },
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUserMapRepository).finishCampaign('user-1', 'VICTORY', new Date()),
		).resolves.toEqual({ status: 'NOT_COMPLETE' });
		expect(create).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('does not count an unfinished campaign as a victory', async () => {
		const progress = {
			mapData: {
				mapId: 'map-1',
				startNodeId: 'start',
				bossNodeId: 'boss',
				floors: [
					{ index: 0, nodes: [{ id: 'start', type: 'START', x: 50, nextNodeIds: [] }] },
					{ index: 1, nodes: [{ id: 'boss', type: 'BOSS', x: 50, nextNodeIds: [] }] },
				],
			},
			partyData: [],
			currentNodeId: 'start',
			activeEncounterPokemonId: null,
			activeBattleData: null,
			createdAt: new Date(Date.now() - 60_000),
			expiresAt: new Date(Date.now() + 60_000),
		};
		const create = jest.fn();
		const deleteProgress = jest.fn();
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue(progress),
				delete: deleteProgress,
			},
			campaignHistory: { create },
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUserMapRepository).finishCampaign(
				'user-1',
				'VICTORY',
				new Date(),
			),
		).resolves.toEqual({ status: 'NOT_COMPLETE' });
		expect(create).not.toHaveBeenCalled();
		expect(deleteProgress).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('lists only the authenticated user history, newest first', async () => {
		const findMany = jest.fn().mockResolvedValue([]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: { campaignHistory: { findMany } },
				},
			],
		}).compile();

		await moduleRef.get(PrismaUserMapRepository).findHistory('user-1');

		expect(findMany).toHaveBeenCalledWith({
			where: { userId: 'user-1' },
			orderBy: { finishedAt: 'desc' },
		});
		await moduleRef.close();
	});
});
