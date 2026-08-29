import {
	IsEmail,
	IsNotEmpty,
	IsString,
	MinLength,
	ValidateIf,
} from 'class-validator';

export class LoginDto {
	@ValidateIf((login) => !login.email)
	@IsString()
	@IsNotEmpty()
	username?: string;

	@ValidateIf((login) => !login.username)
	@IsEmail()
	email?: string;

	@IsString()
	@MinLength(8)
	password!: string;
}
