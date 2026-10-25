export class RoomResponseDto {
	id!: string;
	code!: string;
	status!: 'WAITING' | 'IN_PROGRESS' | 'FINISHED';
	createdAt!: Date;
}
