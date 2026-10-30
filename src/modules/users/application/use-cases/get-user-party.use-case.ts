import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';
import {
	UserPartyResponseDto,
	UserPokemonWithPokemonDto,
} from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class GetUserPartyUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string): Promise<UserPartyResponseDto> {
		try {
			const party = await this.usersRepository.findParty(userId);
			const response = new UserPartyResponseDto();
			response.party = party.map((item) =>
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
