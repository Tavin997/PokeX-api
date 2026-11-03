export class RoomJoinedDto {
	roomId!: string;
	code!: string;
	status!: 'WAITING' | 'IN_PROGRESS' | 'FINISHED';
	members!: Array<{ id: string; username: string; slot: number }>;
	rematchRequestedBy!: string[];
}

export class RoomErrorDto {
	code!: string;
	message!: string;
}

export class RoomLeftDto {
	code!: string;
}

export class RoomForfeitedDto {
	code!: string;
	status!: 'FINISHED';
	winnerUserId!: string;
	forfeitedBy!: string;
	winnerExperience!: number;
	loserExperience!: number;
}

export class RoomFinishedDto {
	code!: string;
	status!: 'FINISHED';
	winnerUserId!: string;
	endReason!: 'KNOCKOUT';
	winnerExperience!: number;
	loserExperience!: number;
}

export class RoomRematchDto {
	code!: string;
	rematchRequestedBy!: string[];
}

export class RoomRematchCancelledDto extends RoomRematchDto {
	cancelledBy!: string;
}
