import { Injectable } from '@nestjs/common';
import { Prisma, RoomStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	BattlePartyPokemon,
	JoinRoomResult,
	OnlineMatchFinish,
	RemoveMemberResult,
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

	findBattleParty(userId: string): Promise<BattlePartyPokemon[]> {
		return this.prisma.userPokemon.findMany({
			where: { userId, inParty: true },
			include: {
				pokemon: {
					include: {
						moves: { include: { move: true }, orderBy: { moveId: 'asc' } },
					},
				},
			},
			orderBy: { partySlot: 'asc' },
		});
	}

	// Finishing a match records it and grants the trainers' XP in the same transaction.
	async saveBattle(
		roomId: string,
		expectedVersion: number,
		battle: Prisma.InputJsonValue | null,
		finish: OnlineMatchFinish | null,
	): Promise<boolean> {
		return this.prisma.$transaction(async (transaction) => {
			const result = await transaction.room.updateMany({
				where: { id: roomId, battleVersion: expectedVersion, status: RoomStatus.IN_PROGRESS },
				data: {
					battleData: battle ?? Prisma.DbNull,
					battleVersion: { increment: 1 },
					...(finish === null ? {} : { status: RoomStatus.FINISHED, winnerId: finish.winnerId }),
				},
			});
			if (result.count !== 1) {
				return false;
			}
			if (finish !== null) {
				const room = await transaction.room.findUniqueOrThrow({
					where: { id: roomId },
					select: { code: true },
				});
				await transaction.onlineMatch.create({
					data: {
						roomCode: room.code,
						winnerId: finish.winnerId,
						loserId: finish.loserId,
						endReason: finish.endReason,
						turns: finish.turns,
						winnerExperience: finish.winnerExperience,
						loserExperience: finish.loserExperience,
					},
				});
				await transaction.user.update({
					where: { id: finish.winnerId },
					data: { experience: { increment: finish.winnerExperience } },
				});
				await transaction.user.update({
					where: { id: finish.loserId },
					data: { experience: { increment: finish.loserExperience } },
				});
			}
			return true;
		});
	}

	// The last member to leave deletes the room, which frees its code.
	removeMember(
		roomId: string,
		userId: string,
		expectedStatus: RoomStatus,
	): Promise<RemoveMemberResult> {
		return this.prisma.$transaction(async (transaction) => {
			const lockedRooms = await transaction.$queryRaw<Array<{ status: RoomStatus }>>`
				SELECT status FROM rooms WHERE id = ${roomId} FOR UPDATE
			`;
			if (lockedRooms.length === 0) {
				return 'NOT_MEMBER';
			}
			if (lockedRooms[0].status !== expectedStatus) {
				return 'STATUS_CHANGED';
			}

			const removed = await transaction.roomMember.deleteMany({ where: { roomId, userId } });
			if (removed.count === 0) {
				return 'NOT_MEMBER';
			}
			const remainingMembers = await transaction.roomMember.count({ where: { roomId } });
			if (remainingMembers === 0) {
				await transaction.room.delete({ where: { id: roomId } });
				return 'ROOM_DELETED';
			}
			return 'REMOVED';
		});
	}
}
