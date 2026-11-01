export class AuthUserDto {
	id!: string;
	username!: string;
	email!: string;
	createdAt!: Date;
	updatedAt!: Date;
}

export class AuthResponseDto {
	accessToken!: string;
	user!: AuthUserDto;
}
