import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PrismaUserMapRepository } from '../src/modules/rooms/infrastructure/repositories/prisma-user-map.repository';

// Learnsets, moves and the bag, read while a Pokémon grows or a ball is thrown (none by default).
function progressionMocks() {
	return {
		pokemonLearnset: { findMany: jest.fn().mockResolvedValue([]) },
		move: { findMany: jest.fn().mockResolvedValue([]) },
		userItem: { findMany: jest.fn().mockResolvedValue([]) },
		item: { findUnique: jest.fn().mockResolvedValue(null) },
	};
}

describe('persisted map node effects', () => {
	it('heals the authenticated user party when advancing into a HEAL node', async () => {
		const transaction = {
			...progressionMocks(),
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
			...progressionMocks(),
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
			...progressionMocks(),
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
			...progressionMocks(),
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
			pokeBalls: 2,
			greatBalls: 0,
			masterBalls: 0,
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
			...progressionMocks(),
			// Pikachu knows Thunder Shock and Growl at level 3 (Thunder Wave only at 8).
			pokemonLearnset: {
				findMany: jest.fn().mockResolvedValue([
					{ pokemonId: 25, moveId: 84, level: 1 },
					{ pokemonId: 25, moveId: 45, level: 1 },
					{ pokemonId: 25, moveId: 86, level: 8 },
				]),
			},
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue(progress),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				update: jest.fn().mockResolvedValue({}),
			},
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
			userPokemon: {
				count: jest.fn().mockResolvedValue(0),
				create: jest.fn().mockResolvedValue(createdPokemon),
			},
			pokemonEvolution: { findMany: jest.fn().mockResolvedValue([{ fromPokemonId: 25, toPokemonId: 26 }]) },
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
			evolutions: [],
			balls: { pokeBalls: 1, greatBalls: 0, ultraBalls: 0, masterBalls: 0 },
		});
		expect(transaction.userMapProgress.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				data: { pendingCapturePokemonId: null, pendingCaptureLevel: null, pokeBalls: { decrement: 1 } },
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
		// Level 3 is below any drawn level: it arrives as the species that was defeated.
		expect(transaction.userPokemon.create).toHaveBeenCalledWith({
			data: {
				userId: 'user-1',
				pokemonId: 25,
				inParty: false,
				partySlot: null,
				experience: 27,
				level: 3,
				firstEvolutionLevel: expect.any(Number),
				secondEvolutionLevel: expect.any(Number),
				moveIds: [84, 45],
				knownMoveIds: [84, 45],
				currentHp: 16,
			},
		});
		await moduleRef.close();
	});

	it('evolves a Pokémon captured past its drawn levels and registers the new species', async () => {
		const createdPokemon = { id: 'captured-raichu', userId: 'user-1', pokemonId: 26, level: 30 };
		const species = (id: number, name: string, hp: number) => ({
			id,
			name,
			frontSpriteUrl: null,
			backSpriteUrl: null,
			types: ['electric'],
			stats: [{ name: 'hp', baseStat: hp }],
		});
		const transaction = {
			...progressionMocks(),
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					pendingCapturePokemonId: 25,
					pendingCaptureLevel: 30,
					pokeBalls: 2,
					greatBalls: 0,
					masterBalls: 0,
					activeBattleData: null,
					activeEncounterPokemonId: null,
					expiresAt: new Date(Date.now() + 60_000),
				}),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				update: jest.fn().mockResolvedValue({}),
			},
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
			userPokemon: {
				count: jest.fn().mockResolvedValue(0),
				create: jest.fn().mockResolvedValue(createdPokemon),
			},
			pokemonEvolution: { findMany: jest.fn().mockResolvedValue([{ fromPokemonId: 25, toPokemonId: 26 }]) },
			pokemon: {
				findMany: jest.fn().mockResolvedValue([species(25, 'pikachu', 35), species(26, 'raichu', 60)]),
				findUniqueOrThrow: jest.fn(),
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

		const result = await moduleRef.get(PrismaUserMapRepository).resolvePendingCapture('user-1', true, 25);

		expect(result).toMatchObject({
			status: 'CAPTURED',
			evolutions: [{
				userPokemonId: 'captured-raichu',
				level: 30,
				from: { id: 25, name: 'pikachu' },
				to: { id: 26, name: 'raichu' },
			}],
		});
		expect(transaction.userPokemon.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				pokemonId: 26,
				level: 30,
				currentHp: Math.floor((2 * 60 * 30) / 100) + 30 + 10,
			}),
		});
		expect(transaction.pokedexEntry.upsert).toHaveBeenCalledWith({
			where: { userId_pokemonId: { userId: 'user-1', pokemonId: 26 } },
			create: { userId: 'user-1', pokemonId: 26, seen: true, caught: true },
			update: { seen: true, caught: true },
		});
		await moduleRef.close();
	});

	it('adds another Pokémon when the trainer already has the captured species', async () => {
		const createdPokemon = { id: 'second-pikachu', userId: 'user-1', pokemonId: 25, level: 3 };
		const transaction = {
			...progressionMocks(),
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					pendingCapturePokemonId: 25,
					pendingCaptureLevel: 3,
					pokeBalls: 2,
					greatBalls: 0,
					masterBalls: 0,
					activeBattleData: null,
					activeEncounterPokemonId: null,
					expiresAt: new Date(Date.now() + 60_000),
				}),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				update: jest.fn().mockResolvedValue({}),
			},
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
			userPokemon: {
				count: jest.fn().mockResolvedValue(1),
				create: jest.fn().mockResolvedValue(createdPokemon),
			},
			pokemonEvolution: { findMany: jest.fn().mockResolvedValue([]) },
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
		).resolves.toEqual({ status: 'CAPTURED', pokemon: createdPokemon, alreadyOwned: true, evolutions: [], balls: { pokeBalls: 1, greatBalls: 0, ultraBalls: 0, masterBalls: 0 } });
		expect(transaction.userPokemon.create).toHaveBeenCalled();
		expect(transaction.userMapProgress.update).toHaveBeenCalledWith({
			where: { userId: 'user-1' },
			data: { capturedPokemonIds: { push: 'second-pikachu' } },
		});
		await moduleRef.close();
	});

	it('consumes a failed capture attempt and marks only the species as seen', async () => {
		const transaction = {
			...progressionMocks(),
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn()
					.mockResolvedValueOnce({
						pendingCapturePokemonId: 25,
						pendingCaptureLevel: 3,
						pokeBalls: 2,
						greatBalls: 0,
						masterBalls: 0,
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
		).resolves.toEqual({ status: 'FAILED', balls: { pokeBalls: 1, greatBalls: 0, ultraBalls: 0, masterBalls: 0 } });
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
