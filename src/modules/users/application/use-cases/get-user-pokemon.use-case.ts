import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CollectionQuery } from '../../domain/entities/collection-query';
import { UsersRepository } from '../../domain/repositories/users.repository';
import {
	UserPokemonPageResponseDto,
	UserPokemonWithPokemonDto,
} from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class GetUserPokemonUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	// A page past the last one comes back empty (with the real `total`).
	async execute(userId: string, query: CollectionQuery): Promise<UserPokemonPageResponseDto> {
		try {
			const { total, pokemon } = await this.usersRepository.findPokemonPage(userId, query);
			const response = new UserPokemonPageResponseDto();
			response.pokemon = pokemon.map((item) =>
				Object.assign(new UserPokemonWithPokemonDto(), item),
			);
			response.page = query.page;
			response.pageSize = query.pageSize;
			response.total = total;
			response.totalPages = Math.ceil(total / query.pageSize);
			return response;
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
