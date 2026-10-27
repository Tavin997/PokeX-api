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
			data: { currentHp: 11 },
		});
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
