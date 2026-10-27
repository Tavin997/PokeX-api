import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
	PokemonInActiveBattleError,
	PokemonNotInPartyError,
	PokemonNotOwnedError,
} from '../../domain/errors/user-pokemon.errors';
import { UsersRepository } from '../../domain/repositories/users.repository';
import { UserPokemonDto } from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class RemovePokemonFromPartyUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, userPokemonId: string): Promise<UserPokemonDto> {
		try {
			const pokemon = await this.usersRepository.removePokemonFromParty(
				userId,
				userPokemonId,
			);
			return Object.assign(new UserPokemonDto(), pokemon);
		} catch (error) {
			if (error instanceof PokemonNotOwnedError) {
				throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
			}
			if (error instanceof PokemonNotInPartyError) {
				throw new BadRequestException('Esse Pokémon não está na party');
			}
			if (error instanceof PokemonInActiveBattleError) {
				throw new BadRequestException('Não é possível remover o Pokémon que está em uma batalha ativa');
			}
			throw error;
		}
	}
}
