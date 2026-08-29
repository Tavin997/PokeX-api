import { IsNotEmpty, IsString, Length, Matches } from 'class-validator';

export class JoinRoomDto {
	@IsString()
	@IsNotEmpty()
	@Length(6, 6)
	@Matches(/^\d{6}$/)
	code!: string;
}