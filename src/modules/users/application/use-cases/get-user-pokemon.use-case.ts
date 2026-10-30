import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
	UserPokemonWithPokemon,
	UsersRepository,
} from '../../domain/repositories/users.repository';
import {
	UserPokemonCollectionResponseDto,
	UserPokemonWithPokemonDto,
} from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class GetUserPokemonUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string): Promise<UserPokemonCollectionResponseDto> {
		try {
			const pokemon = await this.usersRepository.findPokemon(userId);
			const response = new UserPokemonCollectionResponseDto();
			response.pokemon = pokemon.map((item) =>
				Object.assign(new UserPokemonWithPokemonDto(), item),
			);
			return response;
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}