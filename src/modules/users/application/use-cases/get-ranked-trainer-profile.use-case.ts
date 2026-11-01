import { Injectable, NotFoundException } from '@nestjs/common';
import { UsersRepository } from '../../domain/repositories/users.repository';

@Injectable()
export class GetRankedTrainerProfileUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string) {
		const trainer = await this.usersRepository.findRankedTrainerProfile(userId);
		if (!trainer) {
			throw new NotFoundException('Treinador não encontrado');
		}
		return trainer;
	}
}
