import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
	UserPokemonWithPokemon,
	UsersRepository,
} from '../../domain/repositories/users.repository';
import {
	UserPokemonListResponseDto,
	UserPokemonWithPokemonDto,
} from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class GetUserPokemonUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string): Promise<UserPokemonListResponseDto> {
		try {
			const pokemon = await this.usersRepository.findPokemon(userId);
			const pokemonDto = pokemon.map((item) => Object.assign(new UserPokemonWithPokemonDto(), item));
			const response = new UserPokemonListResponseDto();
			response.pokemon = pokemonDto;
			response.party = pokemonDto.filter(({ inParty }) => inParty);
			return response;
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}