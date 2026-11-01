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
});
