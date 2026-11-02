import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
	InvalidPartySlotError,
	PokemonNotInPartyError,
	PokemonNotOwnedError,
} from '../../domain/errors/user-pokemon.errors';
import { UsersRepository } from '../../domain/repositories/users.repository';
import {
	UserPartyResponseDto,
	UserPokemonWithPokemonDto,
} from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class MovePartyPokemonUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, userPokemonId: string, slot: number): Promise<UserPartyResponseDto> {
		try {
			await this.usersRepository.movePartyPokemon(userId, userPokemonId, slot);
		} catch (error) {
			if (error instanceof PokemonNotOwnedError) {
				throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
			}
			if (error instanceof PokemonNotInPartyError) {
				throw new BadRequestException('Esse Pokémon não está na party');
			}
			if (error instanceof InvalidPartySlotError) {
				throw new BadRequestException('A posição escolhida não existe na party');
			}
			throw error;
		}

		const party = await this.usersRepository.findParty(userId);
		const response = new UserPartyResponseDto();
		response.party = party.map((item) => Object.assign(new UserPokemonWithPokemonDto(), item));
		return response;
	}
}
