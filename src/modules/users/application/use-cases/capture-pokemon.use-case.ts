import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';
import { UserPokemonDto } from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class CapturePokemonUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, pokemonId: number): Promise<UserPokemonDto> {
		try {
			const pokemon = await this.usersRepository.addPokemonToCollection(userId, pokemonId);
			return Object.assign(new UserPokemonDto(), pokemon);
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
