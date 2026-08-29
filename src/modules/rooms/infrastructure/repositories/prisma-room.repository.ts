import { Injectable } from '@nestjs/common';
import { Room } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { RoomRepository } from '../../domain/repositories/room.repository';

@Injectable()
export class PrismaRoomRepository implements RoomRepository {
	constructor(private readonly prisma: PrismaService) {}

	create(code: string): Promise<Room> {
		return this.prisma.room.create({ data: { code } });
	}

	findByCode(code: string): Promise<Room | null> {
		return this.prisma.room.findUnique({ where: { code } });
	}
}