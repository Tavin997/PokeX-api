import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';
import { UserProfileDto } from '../../presentation/dto/user-profile.dto';

@Injectable()
export class GetUserProfileUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string): Promise<UserProfileDto> {
		try {
			const user = await this.usersRepository.findById(userId);

			if (!user) {
				throw new NotFoundException('Usuário não encontrado');
			}

			const { passwordHash: _passwordHash, ...safeUser } = user;
			return Object.assign(new UserProfileDto(), safeUser);
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
