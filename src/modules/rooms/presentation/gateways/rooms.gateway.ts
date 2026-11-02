import { HttpException } from '@nestjs/common';
import {
	ConnectedSocket,
	OnGatewayConnection,
	MessageBody,
	OnGatewayDisconnect,
	SubscribeMessage,
	WebSocketGateway,
	WebSocketServer,
} from '@nestjs/websockets';
import { ClassConstructor, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Namespace, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { AuthenticatedUser } from '../../../../shared/guards/jwt-auth.guard';
import {
	OnlineBattleUpdate,
	OnlineBattleUseCase,
	toOnlineBattleView,
} from '../../application/use-cases/online-battle.use-case';
import { RoomRepository } from '../../domain/repositories/room.repository';
import {
	BattleRoomDto,
	ChooseBattleMoveDto,
	SelectBattlePokemonDto,
} from '../dto/battle-events.dto';
import { JoinRoomDto } from '../dto/join-room.dto';
import { RoomErrorDto, RoomJoinedDto } from '../dto/room-events.dto';

class BattleEventError extends Error {
	constructor(readonly code: string, message: string) {
		super(message);
	}
}

const HTTP_STATUS_ERROR_CODES: Record<number, string> = {
	400: 'BAD_REQUEST',
	404: 'NOT_FOUND',
	409: 'CONFLICT',
};

@WebSocketGateway({ namespace: 'rooms', cors: { origin: '*' } })
export class RoomsGateway implements OnGatewayConnection, OnGatewayDisconnect {
	@WebSocketServer()
	server!: Namespace;

	constructor(
		private readonly roomRepository: RoomRepository,
		private readonly jwtService: JwtService,
		private readonly onlineBattleUseCase: OnlineBattleUseCase,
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
			await client.join(this.userChannel(user.sub));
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
		if (room.battleData !== null && room.battleData !== undefined) {
			await this.handleBattleEvent(client, BattleRoomDto, { code: room.code }, (payload, userId) =>
				this.onlineBattleUseCase.get(payload.code, userId), false);
		}
	}

	@SubscribeMessage('battle:get')
	getBattle(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleBattleEvent(client, BattleRoomDto, payload, (battle, userId) =>
			this.onlineBattleUseCase.get(battle.code, userId), false);
	}

	@SubscribeMessage('battle:select-pokemon')
	selectBattlePokemon(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleBattleEvent(client, SelectBattlePokemonDto, payload, (selection, userId) =>
			this.onlineBattleUseCase.selectPokemon(selection.code, userId, selection.userPokemonId));
	}

	@SubscribeMessage('battle:move')
	chooseBattleMove(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleBattleEvent(client, ChooseBattleMoveDto, payload, (choice, userId) =>
			this.onlineBattleUseCase.chooseMove(choice.code, userId, choice.moveId));
	}

	@SubscribeMessage('battle:forfeit')
	forfeitBattle(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleBattleEvent(client, BattleRoomDto, payload, (battle, userId) =>
			this.onlineBattleUseCase.forfeit(battle.code, userId));
	}

	handleDisconnect(client: Socket): void {
		delete client.data.roomCode;
	}

	private roomName(code: string): string {
		return `room:${code}`;
	}

	private userChannel(userId: string): string {
		return `user:${userId}`;
	}

	// Validates the payload, runs the action and sends each member their own view of the battle.
	private async handleBattleEvent<T extends object>(
		client: Socket,
		dto: ClassConstructor<T>,
		payload: unknown,
		action: (payload: T, userId: string) => Promise<OnlineBattleUpdate>,
		broadcast = true,
	): Promise<void> {
		try {
			const userId = client.data.userId;
			if (typeof userId !== 'string' || userId.length === 0) {
				throw new BattleEventError('UNAUTHORIZED', 'Autentique-se antes de batalhar');
			}
			const input = plainToInstance(dto, payload ?? {});
			const errors = await validate(input);
			if (errors.length > 0) {
				throw new BattleEventError('VALIDATION_ERROR', 'Dados do evento de batalha inválidos');
			}

			const update = await action(input, userId);
			if (!broadcast) {
				client.emit('battle:state', toOnlineBattleView(update, userId));
				return;
			}
			for (const memberId of update.memberIds) {
				this.server
					.to(this.userChannel(memberId))
					.emit('battle:state', toOnlineBattleView(update, memberId));
			}
		} catch (error) {
			client.emit('battle:error', this.toBattleError(error));
		}
	}

	private toBattleError(error: unknown): RoomErrorDto {
		const errorPayload = new RoomErrorDto();
		if (error instanceof BattleEventError) {
			errorPayload.code = error.code;
			errorPayload.message = error.message;
		} else if (error instanceof HttpException && HTTP_STATUS_ERROR_CODES[error.getStatus()]) {
			errorPayload.code = HTTP_STATUS_ERROR_CODES[error.getStatus()];
			errorPayload.message = error.message;
		} else {
			errorPayload.code = 'INTERNAL_ERROR';
			errorPayload.message = 'Não foi possível processar o evento de batalha';
		}
		return errorPayload;
	}
}