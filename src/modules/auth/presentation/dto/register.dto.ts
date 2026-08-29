import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class RegisterDto {
	@IsString()
	@IsNotEmpty()
	@MinLength(3)
	username!: string;

	@IsEmail()
	email!: string;

	@IsString()
	@MinLength(8)
	password!: string;
}
