import { Injectable } from '@nestjs/common';
import { RoomStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	JoinRoomResult,
	RoomRepository,
	RoomWithMembers,
} from '../../domain/repositories/room.repository';

@Injectable()
export class PrismaRoomRepository implements RoomRepository {
	constructor(private readonly prisma: PrismaService) {}

	create(code: string, userId: string): Promise<RoomWithMembers> {
		return this.prisma.room.create({
			data: {
				code,
				members: { create: { userId, slot: 1 } },
			},
			include: { members: { include: { user: { select: { id: true, username: true } } } } },
		});
	}

	findByCode(code: string): Promise<RoomWithMembers | null> {
		return this.prisma.room.findUnique({
			where: { code },
			include: {
				members: {
					include: { user: { select: { id: true, username: true } } },
					orderBy: { slot: 'asc' },
				},
			},
		});
	}

	async joinByCode(code: string, userId: string): Promise<JoinRoomResult> {
		return this.prisma.$transaction(async (transaction) => {
			const lockedRooms = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM rooms WHERE code = ${code} FOR UPDATE
			`;
			if (lockedRooms.length === 0) {
				return { room: null, error: 'ROOM_NOT_FOUND' };
			}

			let room = await transaction.room.findUnique({
				where: { code },
				include: {
					members: {
						include: { user: { select: { id: true, username: true } } },
						orderBy: { slot: 'asc' },
					},
				},
			});
			if (!room) {
				return { room: null, error: 'ROOM_NOT_FOUND' };
			}

			const existingMember = room.members.some((member) => member.userId === userId);
			if (existingMember) {
				return { room, error: null, added: false };
			}
			if (room.members.length >= 2) {
				return { room: null, error: 'ROOM_FULL' };
			}
			if (room.status !== RoomStatus.WAITING) {
				return { room: null, error: 'ROOM_UNAVAILABLE' };
			}

			await transaction.roomMember.create({
				data: { roomId: room.id, userId, slot: 2 },
			});
			await transaction.room.update({
				where: { id: room.id },
				data: { status: RoomStatus.IN_PROGRESS },
			});

			room = await transaction.room.findUnique({
				where: { id: room.id },
				include: {
					members: {
						include: { user: { select: { id: true, username: true } } },
						orderBy: { slot: 'asc' },
					},
				},
			});
			if (!room) {
				return { room: null, error: 'ROOM_NOT_FOUND' };
			}
			return { room, error: null, added: true };
		});
	}
}