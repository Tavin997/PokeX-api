import { Injectable } from '@nestjs/common';
import { toBattleMoves } from '../../../battles/domain/battle-rules';
import { battleMoveIds } from '../../../pokemon/domain/entities/pokemon-moves';
import { Prisma, RoomStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	BattlePartyPokemon,
	JoinRoomResult,
	OnlineMatchFinish,
	RematchResult,
	RemoveMemberResult,
	RoomRepository,
	RoomWithMembers,
} from '../../domain/repositories/room.repository';

const roomWithMembersInclude = {
	members: {
		include: { user: { select: { id: true, username: true } } },
		orderBy: { slot: 'asc' as const },
	},
};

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

	async findBattleParty(userId: string): Promise<BattlePartyPokemon[]> {
		const party = await this.prisma.userPokemon.findMany({
			where: { userId, inParty: true },
			include: { pokemon: true, heldItem: true },
			orderBy: { partySlot: 'asc' },
		});
		// Pokémon saved before moves were learned use the default ones of their species and level.
		const learnsets = await this.prisma.pokemonLearnset.findMany({
			where: { pokemonId: { in: party.map(({ pokemonId }) => pokemonId) }, method: 'LEVEL_UP' },
			select: { pokemonId: true, moveId: true, level: true },
		});
		const ids = party.map((member) => battleMoveIds(
			member,
			learnsets.filter(({ pokemonId }) => pokemonId === member.pokemonId),
		));
		const moves = await this.prisma.move.findMany({ where: { id: { in: [...new Set(ids.flat())] } } });
		return party.map((member, index) => ({ ...member, battleMoves: toBattleMoves(ids[index], moves) }));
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

	// A new match starts in the same room once both members asked for it.
	requestRematch(code: string, userId: string): Promise<RematchResult> {
		return this.prisma.$transaction(async (transaction) => {
			const { room, refusal } = await this.lockFinishedRoom(transaction, code, userId);
			if (!room) {
				return refusal;
			}
			const requestedBy = [...new Set([...room.rematchRequestedBy, userId])];
			const everyoneAsked = room.members.every((member) => requestedBy.includes(member.userId));
			const updated = await transaction.room.update({
				where: { id: room.id },
				data: everyoneAsked
					? {
						status: RoomStatus.IN_PROGRESS,
						battleData: Prisma.DbNull,
						battleVersion: { increment: 1 },
						winnerId: null,
						rematchRequestedBy: [],
					}
					: { rematchRequestedBy: requestedBy },
				include: roomWithMembersInclude,
			});
			return { status: everyoneAsked ? 'STARTED' : 'REQUESTED', room: updated };
		});
	}

	// Withdraws one's own request or declines the opponent's: either way nobody is asking anymore.
	cancelRematch(code: string, userId: string): Promise<RematchResult> {
		return this.prisma.$transaction(async (transaction) => {
			const { room, refusal } = await this.lockFinishedRoom(transaction, code, userId);
			if (!room) {
				return refusal;
			}
			const updated = await transaction.room.update({
				where: { id: room.id },
				data: { rematchRequestedBy: [] },
				include: roomWithMembersInclude,
			});
			return { status: 'CANCELLED', room: updated };
		});
	}

	private async lockFinishedRoom(
		transaction: Prisma.TransactionClient,
		code: string,
		userId: string,
	): Promise<
		| { room: RoomWithMembers; refusal: null }
		| { room: null; refusal: Exclude<RematchResult, { room: RoomWithMembers }> }
	> {
		await transaction.$queryRaw`SELECT id FROM rooms WHERE code = ${code} FOR UPDATE`;
		const room = await transaction.room.findUnique({
			where: { code },
			include: roomWithMembersInclude,
		});
		if (!room || !room.members.some((member) => member.userId === userId)) {
			return { room: null, refusal: { status: 'NOT_MEMBER' } };
		}
		if (room.status !== RoomStatus.FINISHED) {
			return { room: null, refusal: { status: 'NOT_FINISHED' } };
		}
		if (room.members.length < 2) {
			return { room: null, refusal: { status: 'OPPONENT_LEFT' } };
		}
		return { room, refusal: null };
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
			// Nobody is left to play a rematch with.
			await transaction.room.update({ where: { id: roomId }, data: { rematchRequestedBy: [] } });
			return 'REMOVED';
		});
	}
}
