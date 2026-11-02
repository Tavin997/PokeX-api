import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
	calculateTrainerLevel,
	experienceToNextTrainerLevel,
} from '../../domain/entities/trainer-level';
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

			return Object.assign(new UserProfileDto(), {
				id: user.id,
				username: user.username,
				email: user.email,
				experience: user.experience,
				level: calculateTrainerLevel(user.experience),
				experienceToNextLevel: experienceToNextTrainerLevel(user.experience),
				coins: user.coins,
				createdAt: user.createdAt,
				updatedAt: user.updatedAt,
			});
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
