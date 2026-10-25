export class RoomJoinedDto {
	roomId!: string;
	code!: string;
	status!: 'WAITING' | 'IN_PROGRESS' | 'FINISHED';
}

export class RoomErrorDto {
	code!: string;
	message!: string;
}
