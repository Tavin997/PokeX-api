import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PrismaRoomRepository } from '../src/modules/rooms/infrastructure/repositories/prisma-room.repository';

describe('removing room members', () => {
	async function createRepository(status: string, remainingMembers: number) {
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([{ status }]),
			roomMember: {
				deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
				count: jest.fn().mockResolvedValue(remainingMembers),
			},
			room: { delete: jest.fn().mockResolvedValue({}), update: jest.fn().mockResolvedValue({}) },
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaRoomRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();
		return { repository: moduleRef.get(PrismaRoomRepository), transaction, moduleRef };
	}

	it('deletes the room when the last member leaves', async () => {
		const { repository, transaction, moduleRef } = await createRepository('WAITING', 0);

		await expect(repository.removeMember('room-1', 'ash', 'WAITING')).resolves.toBe('ROOM_DELETED');
		expect(transaction.roomMember.deleteMany).toHaveBeenCalledWith({
			where: { roomId: 'room-1', userId: 'ash' },
		});
		expect(transaction.room.delete).toHaveBeenCalledWith({ where: { id: 'room-1' } });
		await moduleRef.close();
	});

	it('keeps the room for the remaining member and drops any rematch request', async () => {
		const { repository, transaction, moduleRef } = await createRepository('FINISHED', 1);

		await expect(repository.removeMember('room-1', 'ash', 'FINISHED')).resolves.toBe('REMOVED');
		expect(transaction.room.delete).not.toHaveBeenCalled();
		expect(transaction.room.update).toHaveBeenCalledWith({
			where: { id: 'room-1' },
			data: { rematchRequestedBy: [] },
		});
		await moduleRef.close();
	});

	it('does not remove anyone when the room status changed meanwhile', async () => {
		const { repository, transaction, moduleRef } = await createRepository('IN_PROGRESS', 1);

		await expect(repository.removeMember('room-1', 'ash', 'WAITING')).resolves.toBe('STATUS_CHANGED');
		expect(transaction.roomMember.deleteMany).not.toHaveBeenCalled();
		await moduleRef.close();
	});
});
