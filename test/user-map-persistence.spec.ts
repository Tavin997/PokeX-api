import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PrismaUserMapRepository } from '../src/modules/rooms/infrastructure/repositories/prisma-user-map.repository';

describe('persisted map node effects', () => {
	it('heals the authenticated user party when advancing into a HEAL node', async () => {
		const transaction = {
			userMapProgress: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
			userPokemon: {
				findMany: jest.fn().mockResolvedValue([
					{
						id: 'party-pokemon-1',
						level: 1,
						pokemon: { stats: [{ name: 'hp', baseStat: 45 }] },
					},
				]),
				update: jest.fn().mockResolvedValue({}),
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
			moduleRef.get(PrismaUserMapRepository).advanceProgress(
				'user-1',
				'from-node',
				'heal-node',
				['from-node', 'heal-node'],
				null,
				true,
			),
		).resolves.toBe(true);
		expect(transaction.userPokemon.update).toHaveBeenCalledWith({
			where: { id: 'party-pokemon-1' },
			// A HEAL node also cures sleep, poison and the other conditions.
			data: { currentHp: 11, campaignStatus: null, campaignSleepTurns: null },
		});
		await moduleRef.close();
	});

	it('marks the encountered species as seen without changing caught', async () => {
		const transaction = {
			userMapProgress: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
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
			moduleRef.get(PrismaUserMapRepository).advanceProgress(
				'user-1',
				'from-node',
				'battle-node',
				['from-node', 'battle-node'],
				25,
				false,
			),
		).resolves.toBe(true);
		expect(transaction.pokedexEntry.upsert).toHaveBeenCalledWith({
			where: { userId_pokemonId: { userId: 'user-1', pokemonId: 25 } },
			create: { userId: 'user-1', pokemonId: 25, seen: true, caught: false },
			update: { seen: true },
		});
		await moduleRef.close();
	});

	it('does not mark an encounter as seen if the progress update loses a concurrency race', async () => {
		const transaction = {
			userMapProgress: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
			pokedexEntry: { upsert: jest.fn() },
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
			moduleRef.get(PrismaUserMapRepository).advanceProgress(
				'user-1',
				'from-node',
				'battle-node',
				['from-node', 'battle-node'],
				25,
				false,
			),
		).resolves.toBe(false);
		expect(transaction.pokedexEntry.upsert).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('does not heal party if the progress update loses a concurrency race', async () => {
		const transaction = {
			userMapProgress: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
			userPokemon: {
				findMany: jest.fn(),
				update: jest.fn(),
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
			moduleRef.get(PrismaUserMapRepository).advanceProgress(
				'user-1',
				'from-node',
				'heal-node',
				['from-node', 'heal-node'],
				null,
				true,
			),
		).resolves.toBe(false);
		expect(transaction.userPokemon.findMany).not.toHaveBeenCalled();
		await moduleRef.close();
	});
});

describe('pending battle capture persistence', () => {
	it('adds a successful campaign capture to the collection and Pokédex once', async () => {
		const progress = {
			pendingCapturePokemonId: 25,
			pendingCaptureLevel: 3,
			activeBattleData: null,
			activeEncounterPokemonId: null,
			expiresAt: new Date(Date.now() + 60_000),
		};
		const createdPokemon = {
			id: 'captured-pokemon',
			userId: 'user-1',
			pokemonId: 25,
			level: 3,
		};
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue(progress),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				update: jest.fn().mockResolvedValue({}),
			},
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
			userPokemon: {
				findFirst: jest.fn().mockResolvedValue(null),
				create: jest.fn().mockResolvedValue(createdPokemon),
			},
			pokemon: {
				findUniqueOrThrow: jest.fn().mockResolvedValue({
					stats: [{ name: 'hp', baseStat: 50 }],
				}),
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
			moduleRef.get(PrismaUserMapRepository).resolvePendingCapture('user-1', true, 25),
		).resolves.toEqual({
			status: 'CAPTURED',
			pokemon: createdPokemon,
			alreadyOwned: false,
		});
		expect(transaction.userMapProgress.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				data: { pendingCapturePokemonId: null, pendingCaptureLevel: null },
			}),
		);
		expect(transaction.userMapProgress.update).toHaveBeenCalledWith({
			where: { userId: 'user-1' },
			data: { capturedPokemonIds: { push: 'captured-pokemon' } },
		});
		expect(transaction.pokedexEntry.upsert).toHaveBeenCalledWith({
			where: { userId_pokemonId: { userId: 'user-1', pokemonId: 25 } },
			create: { userId: 'user-1', pokemonId: 25, seen: true, caught: true },
			update: { seen: true, caught: true },
		});
		expect(transaction.userPokemon.create).toHaveBeenCalledWith({
			data: {
				userId: 'user-1',
				pokemonId: 25,
				inParty: false,
				experience: 27,
				level: 3,
				currentHp: 16,
			},
		});
		await moduleRef.close();
	});

	it('adds another Pokémon when the trainer already has the captured species', async () => {
		const createdPokemon = { id: 'second-pikachu', userId: 'user-1', pokemonId: 25, level: 3 };
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					pendingCapturePokemonId: 25,
					pendingCaptureLevel: 3,
					activeBattleData: null,
					activeEncounterPokemonId: null,
					expiresAt: new Date(Date.now() + 60_000),
				}),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				update: jest.fn().mockResolvedValue({}),
			},
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
			userPokemon: {
				findFirst: jest.fn().mockResolvedValue({ id: 'first-pikachu' }),
				create: jest.fn().mockResolvedValue(createdPokemon),
			},
			pokemon: {
				findUniqueOrThrow: jest.fn().mockResolvedValue({ stats: [{ name: 'hp', baseStat: 50 }] }),
			},
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: { $transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction) },
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUserMapRepository).resolvePendingCapture('user-1', true, 25),
		).resolves.toEqual({ status: 'CAPTURED', pokemon: createdPokemon, alreadyOwned: true });
		expect(transaction.userPokemon.create).toHaveBeenCalled();
		expect(transaction.userMapProgress.update).toHaveBeenCalledWith({
			where: { userId: 'user-1' },
			data: { capturedPokemonIds: { push: 'second-pikachu' } },
		});
		await moduleRef.close();
	});

	it('consumes a failed capture attempt and marks only the species as seen', async () => {
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn()
					.mockResolvedValueOnce({
						pendingCapturePokemonId: 25,
						pendingCaptureLevel: 3,
						activeBattleData: null,
						activeEncounterPokemonId: null,
						expiresAt: new Date(Date.now() + 60_000),
					})
					.mockResolvedValueOnce({
						pendingCapturePokemonId: null,
						pendingCaptureLevel: null,
						activeBattleData: null,
						activeEncounterPokemonId: null,
						expiresAt: new Date(Date.now() + 60_000),
					}),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
			},
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
			userPokemon: { findFirst: jest.fn(), create: jest.fn() },
			pokemon: { findUniqueOrThrow: jest.fn() },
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
			moduleRef.get(PrismaUserMapRepository).resolvePendingCapture('user-1', false, 25),
		).resolves.toEqual({ status: 'FAILED' });
		await expect(
			moduleRef.get(PrismaUserMapRepository).resolvePendingCapture('user-1', true, 25),
		).resolves.toEqual({ status: 'NOT_AVAILABLE' });
		expect(transaction.pokedexEntry.upsert).toHaveBeenCalledWith({
			where: { userId_pokemonId: { userId: 'user-1', pokemonId: 25 } },
			create: { userId: 'user-1', pokemonId: 25, seen: true, caught: false },
			update: { seen: true },
		});
		expect(transaction.pokedexEntry.upsert).toHaveBeenCalledTimes(1);
		expect(transaction.userPokemon.create).not.toHaveBeenCalled();
		await moduleRef.close();
	});
});
