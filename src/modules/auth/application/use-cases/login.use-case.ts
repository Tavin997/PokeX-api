import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import { UserRepository } from '../../domain/repositories/user.repository';
import {
	AuthResponseDto,
	AuthUserDto,
} from '../../presentation/dto/auth-response.dto';

export interface LoginInput {
	username?: string;
	email?: string;
	password: string;
}

export type LoginOutput = AuthResponseDto;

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

		const response = new AuthResponseDto();
		response.accessToken = await this.jwtService.signAsync({
			sub: user.id,
			username: user.username,
			email: user.email,
		});
		response.user = Object.assign(new AuthUserDto(), {
			id: user.id,
			username: user.username,
			email: user.email,
			createdAt: user.createdAt,
			updatedAt: user.updatedAt,
		});
		return response;
	}
}
