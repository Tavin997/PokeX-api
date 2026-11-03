import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { RoomRepository } from '../../domain/repositories/room.repository';
import { RoomResponseDto } from '../../presentation/dto/room-response.dto';

export type CreateRoomOutput = RoomResponseDto;

@Injectable()
export class CreateRoomUseCase {
	constructor(private readonly roomRepository: RoomRepository) {}

	async execute(userId: string): Promise<CreateRoomOutput> {
		for (let attempt = 0; attempt < 3; attempt += 1) {
			try {
				const room = await this.roomRepository.create(this.generateCode(), userId);
				const response = new RoomResponseDto();
				response.id = room.id;
				response.code = room.code;
				response.status = room.status;
				response.createdAt = room.createdAt;
				response.members = room.members.map(({ user, slot }) => ({ ...user, slot }));
				response.rematchRequestedBy = room.rematchRequestedBy;
				return response;
			} catch (error) {
				if (!this.isUniqueConstraintError(error) || attempt === 2) {
					throw error;
				}
			}
		}

		throw new Error('Não foi possível gerar o código da sala');
	}

	private generateCode(): string {
		return randomInt(100000, 1000000).toString();
	}

	private isUniqueConstraintError(error: unknown): boolean {
		return (
			typeof error === 'object' &&
			error !== null &&
			'code' in error &&
			error.code === 'P2002'
		);
	}
}