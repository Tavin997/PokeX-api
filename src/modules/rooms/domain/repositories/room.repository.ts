import { Prisma, Room } from '@prisma/client';

export type RoomWithMembers = Prisma.RoomGetPayload<{
	include: {
		members: {
			include: { user: { select: { id: true; username: true } } };
			orderBy: { slot: 'asc' };
		};
	};
}>;

export type JoinRoomResult =
	| { room: RoomWithMembers; error: null; added: boolean }
	| { room: null; error: 'ROOM_NOT_FOUND' | 'ROOM_FULL' | 'ROOM_UNAVAILABLE' };

export abstract class RoomRepository {
	abstract create(code: string, userId: string): Promise<RoomWithMembers>;

	abstract findByCode(code: string): Promise<RoomWithMembers | null>;

	abstract joinByCode(code: string, userId: string): Promise<JoinRoomResult>;
}