import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PrismaRoomRepository } from '../src/modules/rooms/infrastructure/repositories/prisma-room.repository';

describe('persistent room membership', () => {
	it('adds a second member in slot 2 and starts the room', async () => {
		const waitingRoom = {
			id: 'room-1',
			code: '123456',
			status: 'WAITING',
			members: [
				{ userId: 'host-1', slot: 1, user: { id: 'host-1', username: 'ash' } },
			],
		};
		const inProgressRoom = {
			...waitingRoom,
			status: 'IN_PROGRESS',
			members: [
				...waitingRoom.members,
				{ userId: 'guest-1', slot: 2, user: { id: 'guest-1', username: 'misty' } },
			],
		};
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'room-1' }]),
			room: {
				findUnique: jest.fn()
					.mockResolvedValueOnce(waitingRoom)
					.mockResolvedValueOnce(inProgressRoom),
				update: jest.fn().mockResolvedValue({}),
			},
			roomMember: { create: jest.fn().mockResolvedValue({}) },
		};
		const prisma = {
			$transaction: jest.fn((callback: (tx: typeof transaction) => unknown) =>
				callback(transaction),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaRoomRepository,
				{ provide: PrismaService, useValue: prisma },
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaRoomRepository).joinByCode('123456', 'guest-1'),
		).resolves.toMatchObject({ room: { status: 'IN_PROGRESS' }, added: true });
		expect(transaction.roomMember.create).toHaveBeenCalledWith({
			data: { roomId: 'room-1', userId: 'guest-1', slot: 2 },
		});
		expect(transaction.room.update).toHaveBeenCalledWith({
			where: { id: 'room-1' },
			data: { status: 'IN_PROGRESS' },
		});
		await moduleRef.close();
	});

	it('does not add a third member to a full room', async () => {
		const fullRoom = {
			id: 'room-1',
			code: '123456',
			status: 'IN_PROGRESS',
			members: [
				{ userId: 'host-1', slot: 1, user: { id: 'host-1', username: 'ash' } },
				{ userId: 'guest-1', slot: 2, user: { id: 'guest-1', username: 'misty' } },
			],
		};
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'room-1' }]),
			room: { findUnique: jest.fn().mockResolvedValue(fullRoom) },
			roomMember: { create: jest.fn() },
		};
		const prisma = {
			$transaction: jest.fn((callback: (tx: typeof transaction) => unknown) =>
				callback(transaction),
			),
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaRoomRepository,
				{ provide: PrismaService, useValue: prisma },
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaRoomRepository).joinByCode('123456', 'player-3'),
		).resolves.toEqual({ room: null, error: 'ROOM_FULL' });
		expect(transaction.roomMember.create).not.toHaveBeenCalled();
		await moduleRef.close();
	});
});
