import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { LeaveRoomUseCase } from '../src/modules/rooms/application/use-cases/leave-room.use-case';
import { OnlineBattleUseCase } from '../src/modules/rooms/application/use-cases/online-battle.use-case';
import { RematchRoomUseCase } from '../src/modules/rooms/application/use-cases/rematch-room.use-case';
import { RoomRepository } from '../src/modules/rooms/domain/repositories/room.repository';
import { RoomsGateway } from '../src/modules/rooms/presentation/gateways/rooms.gateway';

describe('authenticated online room gateway', () => {
	it('rejects a connection without a JWT', async () => {
		const repository = { joinByCode: jest.fn() };
		const jwtService = { verifyAsync: jest.fn() };
		const gateway = new RoomsGateway(
			repository as unknown as RoomRepository,
			jwtService as unknown as JwtService,
			{} as OnlineBattleUseCase,
			{} as LeaveRoomUseCase,
			{} as RematchRoomUseCase,
		);
		const client = {
			handshake: { auth: {} },
			data: {},
			emit: jest.fn(),
			disconnect: jest.fn(),
		} as unknown as Socket;

		await gateway.handleConnection(client);

		expect(client.emit).toHaveBeenCalledWith(
			'room:error',
			expect.objectContaining({ code: 'UNAUTHORIZED' }),
		);
		expect(client.disconnect).toHaveBeenCalledWith(true);
	});

	it('persists a join for the JWT user and informs both room members', async () => {
		const room = {
			id: 'room-1',
			code: '123456',
			status: 'IN_PROGRESS',
			members: [
				{ userId: 'host-1', slot: 1, user: { id: 'host-1', username: 'ash' } },
				{ userId: 'guest-1', slot: 2, user: { id: 'guest-1', username: 'misty' } },
			],
		};
		const repository = {
			joinByCode: jest.fn().mockResolvedValue({ room, error: null, added: true }),
		};
		const jwtService = {
			verifyAsync: jest.fn().mockResolvedValue({
				sub: 'guest-1',
				username: 'misty',
				email: 'misty@example.com',
			}),
		};
		const gateway = new RoomsGateway(
			repository as unknown as RoomRepository,
			jwtService as unknown as JwtService,
			{} as OnlineBattleUseCase,
			{} as LeaveRoomUseCase,
			{} as RematchRoomUseCase,
		);
		const roomBroadcast = { emit: jest.fn() };
		const client = {
			handshake: { auth: { token: 'signed-token' } },
			data: {},
			emit: jest.fn(),
			disconnect: jest.fn(),
			join: jest.fn().mockResolvedValue(undefined),
			to: jest.fn().mockReturnValue(roomBroadcast),
		} as unknown as Socket;

		await gateway.handleConnection(client);
		await gateway.joinRoom(client, { code: '123456' });

		expect(repository.joinByCode).toHaveBeenCalledWith('123456', 'guest-1');
		expect(client.emit).toHaveBeenCalledWith(
			'room:joined',
			expect.objectContaining({
				status: 'IN_PROGRESS',
				members: [
					{ id: 'host-1', username: 'ash', slot: 1 },
					{ id: 'guest-1', username: 'misty', slot: 2 },
				],
			}),
		);
		expect(roomBroadcast.emit).toHaveBeenCalledWith(
			'room:player-joined',
			expect.objectContaining({ status: 'IN_PROGRESS' }),
		);
	});
});
