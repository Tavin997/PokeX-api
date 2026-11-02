import { Prisma, RoomStatus } from '@prisma/client';

export type RoomWithMembers = Prisma.RoomGetPayload<{
	include: {
		members: {
			include: { user: { select: { id: true; username: true } } };
			orderBy: { slot: 'asc' };
		};
	};
}>;

export type BattlePartyPokemon = Prisma.UserPokemonGetPayload<{
	include: { pokemon: { include: { moves: { include: { move: true } } } } };
}>;

export type RemoveMemberResult = 'REMOVED' | 'ROOM_DELETED' | 'STATUS_CHANGED' | 'NOT_MEMBER';

export type JoinRoomResult =
	| { room: RoomWithMembers; error: null; added: boolean }
	| { room: null; error: 'ROOM_NOT_FOUND' | 'ROOM_FULL' | 'ROOM_UNAVAILABLE' };

export abstract class RoomRepository {
	abstract create(code: string, userId: string): Promise<RoomWithMembers>;

	abstract findByCode(code: string): Promise<RoomWithMembers | null>;

	abstract joinByCode(code: string, userId: string): Promise<JoinRoomResult>;

	abstract findBattleParty(userId: string): Promise<BattlePartyPokemon[]>;

	abstract saveBattle(
		roomId: string,
		expectedVersion: number,
		battle: Prisma.InputJsonValue | null,
		winnerId: string | null,
	): Promise<boolean>;

	abstract removeMember(
		roomId: string,
		userId: string,
		expectedStatus: RoomStatus,
	): Promise<RemoveMemberResult>;
}