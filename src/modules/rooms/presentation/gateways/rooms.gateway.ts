import {
	ConnectedSocket,
	OnGatewayConnection,
	MessageBody,
	OnGatewayDisconnect,
	SubscribeMessage,
	WebSocketGateway,
} from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { AuthenticatedUser } from '../../../../shared/guards/jwt-auth.guard';
import { RoomRepository } from '../../domain/repositories/room.repository';
import { JoinRoomDto } from '../dto/join-room.dto';
import { RoomErrorDto, RoomJoinedDto } from '../dto/room-events.dto';

@WebSocketGateway({ namespace: 'rooms', cors: { origin: '*' } })
export class RoomsGateway implements OnGatewayConnection, OnGatewayDisconnect {
	constructor(
		private readonly roomRepository: RoomRepository,
		private readonly jwtService: JwtService,
	) {}

	async handleConnection(client: Socket): Promise<void> {
		const token = client.handshake.auth?.token;
		if (typeof token !== 'string' || token.length === 0) {
			client.emit('room:error', { code: 'UNAUTHORIZED', message: 'Token não informado' });
			client.disconnect(true);
			return;
		}

		try {
			const user = await this.jwtService.verifyAsync<AuthenticatedUser>(token);
			client.data.userId = user.sub;
			client.data.username = user.username;
		} catch {
			client.emit('room:error', { code: 'UNAUTHORIZED', message: 'Token inválido ou expirado' });
			client.disconnect(true);
		}
	}

	@SubscribeMessage('room:join')
	async joinRoom(
		@ConnectedSocket() client: Socket,
		@MessageBody() joinPayload: JoinRoomDto,
	): Promise<void> {
		const userId = client.data.userId;
		if (typeof userId !== 'string' || userId.length === 0) {
			const errorPayload = new RoomErrorDto();
			errorPayload.code = 'UNAUTHORIZED';
			errorPayload.message = 'Autentique-se antes de entrar em uma sala';
			client.emit('room:error', errorPayload);
			return;
		}

		const result = await this.roomRepository.joinByCode(joinPayload.code, userId);
		if (!result.room) {
			const messages: Record<string, string> = {
				ROOM_NOT_FOUND: 'Sala não encontrada',
				ROOM_FULL: 'A sala já possui dois jogadores',
				ROOM_UNAVAILABLE: 'Esta sala não está disponível para entrada',
			};
			const errorPayload = new RoomErrorDto();
			errorPayload.code = result.error;
			errorPayload.message = messages[result.error];
			client.emit('room:error', errorPayload);
			return;
		}

		const { room } = result;
		await client.join(this.roomName(room.code));
		client.data.roomCode = room.code;
		const joinedPayload = new RoomJoinedDto();
		joinedPayload.roomId = room.id;
		joinedPayload.code = room.code;
		joinedPayload.status = room.status;
		joinedPayload.members = room.members.map(({ user, slot }) => ({ ...user, slot }));
		client.emit('room:joined', joinedPayload);
		if (result.added) {
			client.to(this.roomName(room.code)).emit('room:player-joined', joinedPayload);
		}
	}

	handleDisconnect(client: Socket): void {
		delete client.data.roomCode;
	}

	private roomName(code: string): string {
		return `room:${code}`;
	}
}