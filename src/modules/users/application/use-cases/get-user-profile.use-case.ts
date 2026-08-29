import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';

export type UserProfile = Omit<User, 'passwordHash'>;

@Injectable()
export class GetUserProfileUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string): Promise<UserProfile> {
		try {
			const user = await this.usersRepository.findById(userId);

			if (!user) {
				throw new NotFoundException('Usuário não encontrado');
			}

			const { passwordHash: _passwordHash, ...safeUser } = user;
			return safeUser;
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
