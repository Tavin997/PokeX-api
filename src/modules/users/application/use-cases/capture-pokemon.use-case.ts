import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';

@Injectable()
export class CapturePokemonUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, pokemonId: number) {
		try {
			return await this.usersRepository.addPokemonToCollection(userId, pokemonId);
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
