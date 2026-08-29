import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { Room } from '@prisma/client';
import { RoomRepository } from '../../domain/repositories/room.repository';

export type CreateRoomOutput = Pick<Room, 'id' | 'code' | 'status' | 'createdAt'>;

@Injectable()
export class CreateRoomUseCase {
	constructor(private readonly roomRepository: RoomRepository) {}

	async execute(): Promise<CreateRoomOutput> {
		for (let attempt = 0; attempt < 3; attempt += 1) {
			try {
				const room = await this.roomRepository.create(this.generateCode());
				return {
					id: room.id,
					code: room.code,
					status: room.status,
					createdAt: room.createdAt,
				};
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