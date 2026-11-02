import { ConflictException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { hash } from 'bcryptjs';
import { UserRepository } from '../../domain/repositories/user.repository';
import {
	AuthResponseDto,
	AuthUserDto,
} from '../../presentation/dto/auth-response.dto';

export interface RegisterInput {
	username: string;
	email: string;
	password: string;
}

export type RegisterOutput = AuthResponseDto;

@Injectable()
export class RegisterUseCase {
	constructor(
		private readonly userRepository: UserRepository,
		private readonly jwtService: JwtService,
	) {}

	async execute(input: RegisterInput): Promise<RegisterOutput> {
		const [usernameExists, emailExists] = await Promise.all([
			this.userRepository.findByUsername(input.username),
			this.userRepository.findByEmail(input.email),
		]);

		if (usernameExists) {
			throw new ConflictException('Username já está em uso');
		}

		if (emailExists) {
			throw new ConflictException('E-mail já está em uso');
		}

		const passwordHash = await hash(input.password, 12);
		const user = await this.createUser(input, passwordHash);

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

	private async createUser(input: RegisterInput, passwordHash: string) {
		try {
			return await this.userRepository.create({
				username: input.username,
				email: input.email,
				passwordHash,
			});
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
				const target = String(error.meta?.target ?? '');
				throw new ConflictException(
					target.includes('email') ? 'E-mail já está em uso' : 'Username já está em uso',
				);
			}
			throw error;
		}
	}
}
