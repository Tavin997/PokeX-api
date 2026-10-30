export class AuthUserDto {
	id!: string;
	username!: string;
	email!: string;
	experience!: number;
	level!: number;
	createdAt!: Date;
	updatedAt!: Date;
}

export class AuthResponseDto {
	accessToken!: string;
	user!: AuthUserDto;
}
