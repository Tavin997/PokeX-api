import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';
import { UserPokemonDto } from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class AddPokemonToPartyUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, userPokemonId: string): Promise<UserPokemonDto> {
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

			const updatedPokemon = await this.usersRepository.addPokemonToParty(userId, userPokemonId);
			return Object.assign(new UserPokemonDto(), updatedPokemon);
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
