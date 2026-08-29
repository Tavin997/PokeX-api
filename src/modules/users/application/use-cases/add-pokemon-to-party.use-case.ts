import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';

@Injectable()
export class AddPokemonToPartyUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, userPokemonId: string) {
		try {
			const pokemon = await this.usersRepository.findUserPokemonById(userPokemonId);
			if (!pokemon) {
				throw new NotFoundException('Pokémon do usuário não encontrado');
			}
			if (pokemon.userId !== userId) {
				throw new NotFoundException('Pokémon não pertence ao usuário');
			}
			if (pokemon.inParty) {
				throw new BadRequestException('Esse Pokémon já está na party');
			}

			return await this.usersRepository.addPokemonToParty(userId, userPokemonId);
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
