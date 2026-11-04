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

describe('battle experience persistence', () => {
	it('applies XP, levels up, and increases current HP atomically with battle completion', async () => {
		const updatePokemon = jest.fn().mockResolvedValue({});
		const transaction = {
			...progressionMocks(),
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					activeBattleData: { turn: 2 },
					expiresAt: new Date(Date.now() + 60_000),
				}),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
			},
			userPokemon: {
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				findFirst: jest.fn().mockResolvedValue({
					id: 'active-pokemon',
					pokemonId: 1,
					experience: 0,
					level: 1,
					firstEvolutionLevel: 16,
					secondEvolutionLevel: 32,
					moveIds: [33],
					knownMoveIds: [33],
					currentHp: 8,
					pokemon: {
						stats: [{ name: 'hp', baseStat: 50 }],
					},
				}),
				update: updatePokemon,
			},
			pokemonEvolution: { findMany: jest.fn().mockResolvedValue([{ fromPokemonId: 1, toPokemonId: 2 }]) },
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
			moduleRef.get(PrismaUserMapRepository).updateBattle(
				'user-1',
				2,
				null,
				'active-pokemon',
				8,
				[{ userPokemonId: 'active-pokemon', experience: 8 }],
			),
		).resolves.toEqual({ evolutions: [], learnedMoves: [] });

		// Attributes follow the level: current HP grows by the maximum HP gained (12 → 14).
		expect(updatePokemon).toHaveBeenCalledWith({
			where: { id: 'active-pokemon' },
			data: {
				experience: 8,
				level: 2,
				moveIds: [33],
				knownMoveIds: [33],
				currentHp: 10,
			},
		});
		await moduleRef.close();
	});

	it('adds a won battle to the campaign summary totals', async () => {
		const transaction = {
			...progressionMocks(),
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					activeBattleData: { turn: 4 },
					experienceData: { 'active-pokemon': 20, 'other-pokemon': 5 },
					expiresAt: new Date(Date.now() + 60_000),
				}),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
			},
			user: { update: jest.fn().mockResolvedValue({}) },
			userPokemon: {
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				findFirst: jest.fn().mockResolvedValue({
					id: 'active-pokemon',
					pokemonId: 74,
					experience: 0,
					level: 1,
					firstEvolutionLevel: 20,
					secondEvolutionLevel: 40,
					moveIds: [33],
					knownMoveIds: [33],
					currentHp: 8,
					pokemon: { stats: [{ name: 'hp', baseStat: 50 }] },
				}),
				update: jest.fn().mockResolvedValue({}),
			},
			pokemonEvolution: { findMany: jest.fn().mockResolvedValue([]) },
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUserMapRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUserMapRepository).updateBattle(
				'user-1',
				4,
				null,
				'active-pokemon',
				8,
				[{ userPokemonId: 'active-pokemon', experience: 8 }],
				{ pokemonId: 74, level: 4 },
				10,
			),
		).resolves.toEqual({ evolutions: [], learnedMoves: [] });

		expect(transaction.userMapProgress.updateMany).toHaveBeenCalledWith({
			where: { userId: 'user-1', expiresAt: { gt: expect.any(Date) } },
			data: expect.objectContaining({
				coinsEarned: { increment: 10 },
				battlesWon: { increment: 1 },
				experienceData: { 'active-pokemon': 28, 'other-pokemon': 5 },
			}),
		});
		await moduleRef.close();
	});

	it('evolves a Pokémon that reaches its drawn level, keeping the level and taking the new attributes', async () => {
		const updatePokemon = jest.fn().mockResolvedValue({});
		const species = (id: number, name: string, hp: number) => ({
			id,
			name,
			frontSpriteUrl: `${name}.png`,
			backSpriteUrl: null,
			types: ['grass'],
			stats: [{ name: 'hp', baseStat: hp }],
		});
		const transaction = {
			...progressionMocks(),
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					activeBattleData: { turn: 5 },
					expiresAt: new Date(Date.now() + 60_000),
				}),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
			},
			userPokemon: {
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
				// Level 15 with 3375 XP; 721 more reach level 16, its drawn first evolution level.
				findFirst: jest.fn().mockResolvedValue({
					id: 'bulbasaur-1',
					pokemonId: 1,
					experience: 3375,
					level: 15,
					firstEvolutionLevel: 16,
					secondEvolutionLevel: 32,
					moveIds: [33],
					knownMoveIds: [33],
					currentHp: 20,
					pokemon: { stats: [{ name: 'hp', baseStat: 45 }] },
				}),
				update: updatePokemon,
			},
			pokemonEvolution: {
				findMany: jest.fn().mockResolvedValue([
					{ fromPokemonId: 1, toPokemonId: 2 },
					{ fromPokemonId: 2, toPokemonId: 3 },
				]),
			},
			pokemon: { findMany: jest.fn().mockResolvedValue([species(1, 'bulbasaur', 45), species(2, 'ivysaur', 60)]) },
			pokedexEntry: { upsert: jest.fn().mockResolvedValue({}) },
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

		const result = await moduleRef.get(PrismaUserMapRepository).updateBattle(
			'user-1',
			5,
			null,
			'bulbasaur-1',
			20,
			[{ userPokemonId: 'bulbasaur-1', experience: 721 }],
		);

		expect(result?.evolutions).toEqual([{
			userPokemonId: 'bulbasaur-1',
			level: 16,
			from: { id: 1, name: 'bulbasaur', frontSpriteUrl: 'bulbasaur.png', backSpriteUrl: null, types: ['grass'] },
			to: { id: 2, name: 'ivysaur', frontSpriteUrl: 'ivysaur.png', backSpriteUrl: null, types: ['grass'] },
		}]);
		// Max HP goes from Bulbasaur at 15 (38) to Ivysaur at 16 (45): the current HP gains the difference.
		expect(updatePokemon).toHaveBeenCalledWith({
			where: { id: 'bulbasaur-1' },
			data: { experience: 4096, level: 16, moveIds: [33], knownMoveIds: [33], pokemonId: 2, currentHp: 27 },
		});
		expect(transaction.pokedexEntry.upsert).toHaveBeenCalledWith({
			where: { userId_pokemonId: { userId: 'user-1', pokemonId: 2 } },
			create: { userId: 'user-1', pokemonId: 2, seen: true, caught: true },
			update: { seen: true, caught: true },
		});
		await moduleRef.close();
	});
});
