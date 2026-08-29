import {
	ConnectedSocket,
	MessageBody,
	OnGatewayDisconnect,
	SubscribeMessage,
	WebSocketGateway,
} from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { RoomStatus } from '@prisma/client';
import { RoomRepository } from '../../domain/repositories/room.repository';
import { JoinRoomDto } from '../dto/join-room.dto';

@WebSocketGateway({ namespace: 'rooms', cors: { origin: '*' } })
export class RoomsGateway implements OnGatewayDisconnect {
	constructor(private readonly roomRepository: RoomRepository) {}

	@SubscribeMessage('room:join')
	async joinRoom(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: JoinRoomDto,
	): Promise<void> {
		const room = await this.roomRepository.findByCode(payload.code);

		if (!room) {
			client.emit('room:error', {
				code: 'ROOM_NOT_FOUND',
				message: 'Sala não encontrada',
			});
			return;
		}

		if (room.status !== RoomStatus.WAITING) {
			client.emit('room:error', {
				code: 'ROOM_UNAVAILABLE',
				message: 'Esta sala não está disponível para entrada',
			});
			return;
		}

		await client.join(this.roomName(room.code));
		client.data.roomCode = room.code;
		client.emit('room:joined', {
			roomId: room.id,
			code: room.code,
			status: room.status,
		});
	}

	handleDisconnect(client: Socket): void {
		delete client.data.roomCode;
	}

	private roomName(code: string): string {
		return `room:${code}`;
	}
}