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
import { RoomErrorDto, RoomJoinedDto } from '../dto/room-events.dto';

@WebSocketGateway({ namespace: 'rooms', cors: { origin: '*' } })
export class RoomsGateway implements OnGatewayDisconnect {
	constructor(private readonly roomRepository: RoomRepository) {}

	@SubscribeMessage('room:join')
	async joinRoom(
		@ConnectedSocket() client: Socket,
		@MessageBody() joinPayload: JoinRoomDto,
	): Promise<void> {
		const room = await this.roomRepository.findByCode(joinPayload.code);

		if (!room) {
			const errorPayload = new RoomErrorDto();
			errorPayload.code = 'ROOM_NOT_FOUND';
			errorPayload.message = 'Sala não encontrada';
			client.emit('room:error', errorPayload);
			return;
		}

		if (room.status !== RoomStatus.WAITING) {
			const errorPayload = new RoomErrorDto();
			errorPayload.code = 'ROOM_UNAVAILABLE';
			errorPayload.message = 'Esta sala não está disponível para entrada';
			client.emit('room:error', errorPayload);
			return;
		}

		await client.join(this.roomName(room.code));
		client.data.roomCode = room.code;
		const joinedPayload = new RoomJoinedDto();
		joinedPayload.roomId = room.id;
		joinedPayload.code = room.code;
		joinedPayload.status = room.status;
		client.emit('room:joined', joinedPayload);
	}

	handleDisconnect(client: Socket): void {
		delete client.data.roomCode;
	}

	private roomName(code: string): string {
		return `room:${code}`;
	}
}