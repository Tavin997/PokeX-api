import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
	UserPokemonWithPokemon,
	UsersRepository,
} from '../../domain/repositories/users.repository';

@Injectable()
export class GetUserPokemonUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string): Promise<{
		pokemon: UserPokemonWithPokemon[];
		party: UserPokemonWithPokemon[];
	}> {
		try {
			const pokemon = await this.usersRepository.findPokemon(userId);

			return {
				pokemon,
				party: pokemon.filter(({ inParty }) => inParty),
			};
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}