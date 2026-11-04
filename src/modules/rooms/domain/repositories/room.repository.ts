import { OnlineMatchEndReason, Prisma, RoomStatus } from '@prisma/client';
import { BattleMove } from '../../../battles/domain/battle-rules';

export type RoomWithMembers = Prisma.RoomGetPayload<{
	include: {
		members: {
			include: { user: { select: { id: true; username: true } } };
			orderBy: { slot: 'asc' };
		};
	};
}>;

// A party Pokémon with the moves the trainer chose for it (`battleMoves`) and its held item.
export type BattlePartyPokemon = Prisma.UserPokemonGetPayload<{
	include: { pokemon: true; heldItem: true };
}> & { battleMoves: BattleMove[] };

export interface OnlineMatchFinish {
	winnerId: string;
	loserId: string;
	endReason: OnlineMatchEndReason;
	turns: number;
	winnerExperience: number;
	loserExperience: number;
}

export type RemoveMemberResult = 'REMOVED' | 'ROOM_DELETED' | 'STATUS_CHANGED' | 'NOT_MEMBER';

// STARTED: both members asked, so the room is back IN_PROGRESS with no battle.
export type RematchResult =
	| { status: 'REQUESTED' | 'STARTED' | 'CANCELLED'; room: RoomWithMembers }
	| { status: 'NOT_MEMBER' }
	| { status: 'NOT_FINISHED' }
	| { status: 'OPPONENT_LEFT' };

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
		finish: OnlineMatchFinish | null,
	): Promise<boolean>;

	abstract requestRematch(code: string, userId: string): Promise<RematchResult>;

	abstract cancelRematch(code: string, userId: string): Promise<RematchResult>;

	abstract removeMember(
		roomId: string,
		userId: string,
		expectedStatus: RoomStatus,
	): Promise<RemoveMemberResult>;
}