import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from '@nestjs/common';
import { RoomStatus } from '@prisma/client';
import { RoomRepository } from '../../domain/repositories/room.repository';
import { OnlineBattleUseCase, RoomForfeitResult } from './online-battle.use-case';

const MAX_LEAVE_ATTEMPTS = 3;

export interface LeaveRoomResult {
	roomId: string;
	roomCode: string;
	status: RoomStatus;
	roomDeleted: boolean;
	remainingMembers: Array<{ id: string; username: string; slot: number }>;
	forfeit: RoomForfeitResult | null;
}

@Injectable()
export class LeaveRoomUseCase {
	constructor(
		private readonly roomRepository: RoomRepository,
		private readonly onlineBattleUseCase: OnlineBattleUseCase,
	) {}

	// Leaving a room with a match in progress counts as giving up.
	async execute(code: string, userId: string): Promise<LeaveRoomResult> {
		for (let attempt = 0; attempt < MAX_LEAVE_ATTEMPTS; attempt += 1) {
			const room = await this.roomRepository.findByCode(code);
			if (!room || !room.members.some((member) => member.userId === userId)) {
				throw new NotFoundException('Sala não encontrada');
			}

			let forfeit: RoomForfeitResult | null = null;
			if (room.status === RoomStatus.IN_PROGRESS) {
				forfeit = await this.forfeitIfStillInProgress(code, userId);
				if (forfeit === null) {
					continue;
				}
			}

			const status = forfeit ? RoomStatus.FINISHED : room.status;
			const removal = await this.roomRepository.removeMember(room.id, userId, status);
			if (removal === 'STATUS_CHANGED') {
				continue;
			}
			if (removal === 'NOT_MEMBER') {
				throw new NotFoundException('Sala não encontrada');
			}

			return {
				roomId: room.id,
				roomCode: room.code,
				status,
				roomDeleted: removal === 'ROOM_DELETED',
				remainingMembers: room.members
					.filter((member) => member.userId !== userId)
					.map(({ user, slot }) => ({ ...user, slot })),
				forfeit,
			};
		}
		throw new ConflictException('A sala foi atualizada em outra requisição');
	}

	private async forfeitIfStillInProgress(
		code: string,
		userId: string,
	): Promise<RoomForfeitResult | null> {
		try {
			return await this.onlineBattleUseCase.forfeit(code, userId);
		} catch (error) {
			const room = await this.roomRepository.findByCode(code);
			if (error instanceof BadRequestException && room?.status === RoomStatus.FINISHED) {
				return null;
			}
			throw error;
		}
	}
}
