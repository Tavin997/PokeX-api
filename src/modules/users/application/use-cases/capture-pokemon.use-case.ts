import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';
import {
	StarterPokemonRequiredError,
	UserNotFoundError,
} from '../../domain/errors/user-pokemon.errors';
import { UserPokemonDto } from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class CapturePokemonUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, pokemonId: number): Promise<UserPokemonDto> {
		if ((await this.usersRepository.findPokemon(userId)).length === 0) {
			throw new BadRequestException('Escolha um Pokémon inicial antes de capturar outros Pokémon');
		}

		try {
			const pokemon = await this.usersRepository.addPokemonToCollection(userId, pokemonId);
			return Object.assign(new UserPokemonDto(), pokemon);
		} catch (error) {
			if (error instanceof StarterPokemonRequiredError) {
				throw new BadRequestException('Escolha um Pokémon inicial antes de capturar outros Pokémon');
			}
			if (error instanceof UserNotFoundError) {
				throw new NotFoundException('Usuário não encontrado');
			}
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
