import {
	BadRequestException,
	Injectable,
	NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
	UserAlreadyHasPokemonError,
	UserNotFoundError,
} from '../../domain/errors/user-pokemon.errors';
import {
	PokemonRepository,
	STARTER_POKEMON_IDS,
} from '../../../pokemon/domain/repositories/pokemon.repository';
import { BasicPokemonDto } from '../../../pokemon/presentation/dto/starter-pokemon.dto';
import { UsersRepository } from '../../domain/repositories/users.repository';

@Injectable()
export class AssignStarterPokemonUseCase {
	constructor(
		private readonly usersRepository: UsersRepository,
		private readonly pokemonRepository: PokemonRepository,
	) {}

	async execute(userId: string, pokemonId: number): Promise<BasicPokemonDto> {
		if (!STARTER_POKEMON_IDS.some((starterId) => starterId === pokemonId)) {
			throw new BadRequestException(
				`Pokémon inicial inválido. IDs permitidos: ${STARTER_POKEMON_IDS.join(', ')}`,
			);
		}

		if ((await this.usersRepository.findPokemon(userId)).length > 0) {
			throw new BadRequestException('O usuário já possui um Pokémon e não pode escolher outro inicial');
		}

		const pokemon = await this.pokemonRepository.findById(pokemonId);

		if (!pokemon) {
			throw new NotFoundException('Pokémon não encontrado');
		}

		try {
			await this.usersRepository.assignStarterPokemon(userId, pokemonId);
		} catch (error) {
			if (error instanceof UserAlreadyHasPokemonError) {
				throw new BadRequestException('O usuário já possui um Pokémon e não pode escolher outro inicial');
			}
			if (error instanceof UserNotFoundError) {
				throw new NotFoundException('Usuário não encontrado');
			}
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}

		return Object.assign(new BasicPokemonDto(), pokemon);
	}
}