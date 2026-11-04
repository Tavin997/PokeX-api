import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
	BattleInProgressError,
	InvalidMoveChoiceError,
	PokemonNotOwnedError,
} from '../../domain/errors/user-pokemon.errors';
import { UsersRepository } from '../../domain/repositories/users.repository';
import { UserPokemonWithPokemonDto } from '../../presentation/dto/user-pokemon.dto';

// The trainer picks up to four of the moves the Pokémon has learned for battle.
@Injectable()
export class SetPokemonMovesUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, userPokemonId: string, moveIds: number[]): Promise<UserPokemonWithPokemonDto> {
		try {
			const pokemon = await this.usersRepository.setBattleMoves(userId, userPokemonId, moveIds);
			return Object.assign(new UserPokemonWithPokemonDto(), pokemon);
		} catch (error) {
			if (error instanceof PokemonNotOwnedError) {
				throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
			}
			if (error instanceof BattleInProgressError) {
				throw new BadRequestException('Não dá para trocar os golpes durante uma batalha');
			}
			if (error instanceof InvalidMoveChoiceError) {
				throw new BadRequestException('Escolha de 1 a 4 golpes diferentes que o Pokémon já aprendeu');
			}
			throw error;
		}
	}
}
