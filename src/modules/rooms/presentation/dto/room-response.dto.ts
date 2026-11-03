export class RoomResponseDto {
	id!: string;
	code!: string;
	status!: 'WAITING' | 'IN_PROGRESS' | 'FINISHED';
	createdAt!: Date;
	members!: Array<{ id: string; username: string; slot: number }>;
	rematchRequestedBy!: string[];
}
