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
