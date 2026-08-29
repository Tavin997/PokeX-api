import { Room } from '@prisma/client';

export abstract class RoomRepository {
	abstract create(code: string): Promise<Room>;

	abstract findByCode(code: string): Promise<Room | null>;
}