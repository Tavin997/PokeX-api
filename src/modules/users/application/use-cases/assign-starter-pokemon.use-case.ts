import {
	Injectable,
	NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
	BasicPokemon,
	PokemonRepository,
} from '../../../pokemon/domain/repositories/pokemon.repository';
import { UsersRepository } from '../../domain/repositories/users.repository';

@Injectable()
export class AssignStarterPokemonUseCase {
	constructor(
		private readonly usersRepository: UsersRepository,
		private readonly pokemonRepository: PokemonRepository,
	) {}

	async execute(userId: string, pokemonId: number): Promise<BasicPokemon> {
		const pokemon = await this.pokemonRepository.findById(pokemonId);

		if (!pokemon) {
			throw new NotFoundException('Pokémon não encontrado');
		}

		try {
			await this.usersRepository.assignStarterPokemon(userId, pokemonId);
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}

		return pokemon;
	}
}