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
import { LeaveRoomUseCase } from '../../application/use-cases/leave-room.use-case';
import {
	OnlineBattleUpdate,
	OnlineBattleUseCase,
	RoomForfeitResult,
	toOnlineBattleView,
} from '../../application/use-cases/online-battle.use-case';
import { RematchRoomUseCase, RematchUpdate } from '../../application/use-cases/rematch-room.use-case';
import { RoomRepository } from '../../domain/repositories/room.repository';
import {
	ChooseBattleMoveDto,
	EvolveBattlePokemonEventDto,
	SelectBattlePokemonDto,
} from '../dto/battle-events.dto';
import { JoinRoomDto } from '../dto/join-room.dto';
import { RoomCodeDto } from '../dto/room-code.dto';
import {
	RoomErrorDto,
	RoomFinishedDto,
	RoomForfeitedDto,
	RoomJoinedDto,
	RoomLeftDto,
	RoomRematchCancelledDto,
	RoomRematchDto,
} from '../dto/room-events.dto';

class SocketEventError extends Error {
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
		private readonly leaveRoomUseCase: LeaveRoomUseCase,
		private readonly rematchRoomUseCase: RematchRoomUseCase,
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
		joinedPayload.rematchRequestedBy = room.rematchRequestedBy;
		client.emit('room:joined', joinedPayload);
		if (result.added) {
			client.to(this.roomName(room.code)).emit('room:player-joined', joinedPayload);
		}
		if (room.battleData !== null && room.battleData !== undefined) {
			await this.getBattle(client, { code: room.code });
		}
	}

	@SubscribeMessage('room:forfeit')
	forfeitRoom(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleEvent(client, 'room:error', RoomCodeDto, payload, async ({ code }, userId) => {
			this.emitForfeit(await this.onlineBattleUseCase.forfeit(code, userId));
		});
	}

	@SubscribeMessage('room:leave')
	leaveRoom(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleEvent(client, 'room:error', RoomCodeDto, payload, async ({ code }, userId) => {
			const result = await this.leaveRoomUseCase.execute(code, userId);
			if (result.forfeit) {
				this.emitForfeit(result.forfeit);
			}

			this.server.in(this.userChannel(userId)).socketsLeave(this.roomName(result.roomCode));
			if (client.data.roomCode === result.roomCode) {
				delete client.data.roomCode;
			}
			const leftPayload = new RoomLeftDto();
			leftPayload.code = result.roomCode;
			this.server.to(this.userChannel(userId)).emit('room:left', leftPayload);

			if (!result.roomDeleted) {
				const roomPayload = new RoomJoinedDto();
				roomPayload.roomId = result.roomId;
				roomPayload.code = result.roomCode;
				roomPayload.status = result.status;
				roomPayload.members = result.remainingMembers;
				roomPayload.rematchRequestedBy = [];
				for (const member of result.remainingMembers) {
					this.server.to(this.userChannel(member.id)).emit('room:player-left', roomPayload);
				}
			}
		});
	}

	// Asking twice is harmless; when both members asked, a new match starts in the same room.
	@SubscribeMessage('room:rematch')
	requestRematch(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleEvent(client, 'room:error', RoomCodeDto, payload, async ({ code }, userId) => {
			this.emitRematch(await this.rematchRoomUseCase.request(code, userId), userId);
		});
	}

	@SubscribeMessage('room:rematch-cancel')
	cancelRematch(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleEvent(client, 'room:error', RoomCodeDto, payload, async ({ code }, userId) => {
			this.emitRematch(await this.rematchRoomUseCase.cancel(code, userId), userId);
		});
	}

	@SubscribeMessage('battle:get')
	getBattle(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleEvent(client, 'battle:error', RoomCodeDto, payload, async ({ code }, userId) => {
			const update = await this.onlineBattleUseCase.get(code, userId);
			client.emit('battle:state', toOnlineBattleView(update, userId));
		});
	}

	@SubscribeMessage('battle:select-pokemon')
	selectBattlePokemon(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleEvent(client, 'battle:error', SelectBattlePokemonDto, payload, async (selection, userId) => {
			this.emitBattleUpdate(
				await this.onlineBattleUseCase.selectPokemon(selection.code, userId, selection.userPokemonId),
			);
		});
	}

	@SubscribeMessage('battle:move')
	chooseBattleMove(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleEvent(client, 'battle:error', ChooseBattleMoveDto, payload, async (choice, userId) => {
			this.emitBattleUpdate(
				await this.onlineBattleUseCase.chooseMove(choice.code, userId, choice.moveId),
			);
		});
	}

	@SubscribeMessage('battle:evolve')
	evolveBattlePokemon(
		@ConnectedSocket() client: Socket,
		@MessageBody() payload: unknown,
	): Promise<void> {
		return this.handleEvent(client, 'battle:error', EvolveBattlePokemonEventDto, payload, async (choice, userId) => {
			this.emitBattleUpdate(
				await this.onlineBattleUseCase.evolve(choice.code, userId, choice.pokemonId),
			);
		});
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

	// Each member receives their own view of the battle on their personal channel.
	private emitBattleState(update: OnlineBattleUpdate): void {
		for (const memberId of update.memberIds) {
			this.server
				.to(this.userChannel(memberId))
				.emit('battle:state', toOnlineBattleView(update, memberId));
		}
	}

	// A knockout also finishes the room, like `room:forfeited` does for giving up.
	private emitBattleUpdate(update: OnlineBattleUpdate): void {
		this.emitBattleState(update);
		if (!update.finish) {
			return;
		}
		const finishedPayload = new RoomFinishedDto();
		finishedPayload.code = update.roomCode;
		finishedPayload.status = 'FINISHED';
		finishedPayload.winnerUserId = update.finish.winnerId;
		finishedPayload.endReason = 'KNOCKOUT';
		finishedPayload.winnerExperience = update.finish.winnerExperience;
		finishedPayload.loserExperience = update.finish.loserExperience;
		for (const memberId of update.memberIds) {
			this.server.to(this.userChannel(memberId)).emit('room:finished', finishedPayload);
		}
	}

	private emitRematch(update: RematchUpdate, userId: string): void {
		const memberIds = update.members.map(({ id }) => id);
		if (update.outcome === 'STARTED') {
			const roomPayload = new RoomJoinedDto();
			roomPayload.roomId = update.roomId;
			roomPayload.code = update.roomCode;
			roomPayload.status = update.status;
			roomPayload.members = update.members;
			roomPayload.rematchRequestedBy = update.rematchRequestedBy;
			for (const memberId of memberIds) {
				this.server.to(this.userChannel(memberId)).emit('room:rematch-started', roomPayload);
			}
			return;
		}

		const rematchPayload = update.outcome === 'CANCELLED'
			? Object.assign(new RoomRematchCancelledDto(), { cancelledBy: userId })
			: new RoomRematchDto();
		rematchPayload.code = update.roomCode;
		rematchPayload.rematchRequestedBy = update.rematchRequestedBy;
		const event = update.outcome === 'CANCELLED' ? 'room:rematch-cancelled' : 'room:rematch-requested';
		for (const memberId of memberIds) {
			this.server.to(this.userChannel(memberId)).emit(event, rematchPayload);
		}
	}

	private emitForfeit(result: RoomForfeitResult): void {
		const forfeitPayload = new RoomForfeitedDto();
		forfeitPayload.code = result.roomCode;
		forfeitPayload.status = 'FINISHED';
		forfeitPayload.winnerUserId = result.winnerUserId;
		forfeitPayload.forfeitedBy = result.forfeitedBy;
		forfeitPayload.winnerExperience = result.winnerExperience;
		forfeitPayload.loserExperience = result.loserExperience;
		for (const memberId of result.memberIds) {
			this.server.to(this.userChannel(memberId)).emit('room:forfeited', forfeitPayload);
		}
		if (result.battle) {
			this.emitBattleState({
				roomCode: result.roomCode,
				memberIds: result.memberIds,
				battle: result.battle,
			});
		}
	}

	// Authenticates and validates the payload; failures go back to the sender only.
	private async handleEvent<T extends object>(
		client: Socket,
		errorEvent: 'room:error' | 'battle:error',
		dto: ClassConstructor<T>,
		payload: unknown,
		handler: (input: T, userId: string) => Promise<void>,
	): Promise<void> {
		try {
			const userId = client.data.userId;
			if (typeof userId !== 'string' || userId.length === 0) {
				throw new SocketEventError('UNAUTHORIZED', 'Autentique-se antes de continuar');
			}
			const input = plainToInstance(dto, payload ?? {});
			const errors = await validate(input);
			if (errors.length > 0) {
				throw new SocketEventError('VALIDATION_ERROR', 'Dados do evento inválidos');
			}
			await handler(input, userId);
		} catch (error) {
			client.emit(errorEvent, this.toEventError(error));
		}
	}

	private toEventError(error: unknown): RoomErrorDto {
		const errorPayload = new RoomErrorDto();
		if (error instanceof SocketEventError) {
			errorPayload.code = error.code;
			errorPayload.message = error.message;
		} else if (error instanceof HttpException && HTTP_STATUS_ERROR_CODES[error.getStatus()]) {
			errorPayload.code = HTTP_STATUS_ERROR_CODES[error.getStatus()];
			errorPayload.message = error.message;
		} else {
			errorPayload.code = 'INTERNAL_ERROR';
			errorPayload.message = 'Não foi possível processar o evento';
		}
		return errorPayload;
	}
}
