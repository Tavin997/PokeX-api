export class RoomJoinedDto {
	roomId!: string;
	code!: string;
	status!: 'WAITING' | 'IN_PROGRESS' | 'FINISHED';
	members!: Array<{ id: string; username: string; slot: number }>;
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
