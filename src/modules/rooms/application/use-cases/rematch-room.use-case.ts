import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { RoomStatus } from '@prisma/client';
import { RematchResult, RoomRepository, RoomWithMembers } from '../../domain/repositories/room.repository';

export interface RematchUpdate {
	roomId: string;
	roomCode: string;
	status: RoomStatus;
	members: Array<{ id: string; username: string; slot: number }>;
	rematchRequestedBy: string[];
	outcome: 'REQUESTED' | 'STARTED' | 'CANCELLED';
}

// A finished room can host a new match between the same members once both ask for it.
@Injectable()
export class RematchRoomUseCase {
	constructor(private readonly roomRepository: RoomRepository) {}

	async request(code: string, userId: string): Promise<RematchUpdate> {
		return this.toUpdate(await this.roomRepository.requestRematch(code, userId));
	}

	async cancel(code: string, userId: string): Promise<RematchUpdate> {
		return this.toUpdate(await this.roomRepository.cancelRematch(code, userId));
	}

	private toUpdate(result: RematchResult): RematchUpdate {
		if (result.status === 'NOT_MEMBER') {
			throw new NotFoundException('Sala não encontrada');
		}
		if (result.status === 'NOT_FINISHED') {
			throw new BadRequestException('A revanche só pode ser combinada depois que a partida termina');
		}
		if (result.status === 'OPPONENT_LEFT') {
			throw new BadRequestException('O oponente saiu da sala; crie uma nova sala para jogar de novo');
		}
		return { ...toRoomSummary(result.room), outcome: result.status };
	}
}

export function toRoomSummary(room: RoomWithMembers): Omit<RematchUpdate, 'outcome'> {
	return {
		roomId: room.id,
		roomCode: room.code,
		status: room.status,
		members: room.members.map(({ user, slot }) => ({ ...user, slot })),
		rematchRequestedBy: room.rematchRequestedBy,
	};
}
