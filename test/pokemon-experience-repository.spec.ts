import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PrismaUserMapRepository } from '../src/modules/rooms/infrastructure/repositories/prisma-user-map.repository';

describe('battle experience persistence', () => {
	it('applies XP, levels up, and increases current HP atomically with battle completion', async () => {
		const updatePokemon = jest.fn().mockResolvedValue({});
		const transaction = {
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
					experience: 0,
					level: 1,
					currentHp: 8,
					pokemon: {
						stats: [{ name: 'hp', baseStat: 50 }],
					},
				}),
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
			moduleRef.get(PrismaUserMapRepository).updateBattle(
				'user-1',
				2,
				null,
				'active-pokemon',
				8,
				[{ userPokemonId: 'active-pokemon', experience: 8 }],
			),
		).resolves.toBe(true);

		expect(updatePokemon).toHaveBeenCalledWith({
			where: { id: 'active-pokemon' },
			data: { experience: 8, level: 2, currentHp: 10 },
		});
		await moduleRef.close();
	});

	it('adds a won battle to the campaign summary totals', async () => {
		const transaction = {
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
					experience: 0,
					level: 1,
					currentHp: 8,
					pokemon: { stats: [{ name: 'hp', baseStat: 50 }] },
				}),
				update: jest.fn().mockResolvedValue({}),
			},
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
		).resolves.toBe(true);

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
});
