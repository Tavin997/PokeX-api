import { IsString, Length, Matches } from 'class-validator';

export class RoomCodeDto {
	@IsString()
	@Length(6, 6)
	@Matches(/^\d{6}$/)
	code!: string;
}
