import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import { User } from '@prisma/client';
import { UserRepository } from '../../domain/repositories/user.repository';

export interface LoginInput {
	username?: string;
	email?: string;
	password: string;
}

export type LoginOutput = {
	accessToken: string;
	user: Omit<User, 'passwordHash'>;
};

@Injectable()
export class LoginUseCase {
	constructor(
		private readonly userRepository: UserRepository,
		private readonly jwtService: JwtService,
	) {}

	async execute(input: LoginInput): Promise<LoginOutput> {
		const user = input.username
			? await this.userRepository.findByUsername(input.username)
			: input.email
				? await this.userRepository.findByEmail(input.email)
				: null;

		if (!user || !(await compare(input.password, user.passwordHash))) {
			throw new UnauthorizedException('Credenciais inválidas');
		}

		const { passwordHash: _passwordHash, ...safeUser } = user;
		return {
			accessToken: await this.jwtService.signAsync({
				sub: user.id,
				username: user.username,
				email: user.email,
			}),
			user: safeUser,
		};
	}
}
