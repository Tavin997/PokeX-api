import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { STAT_NAMES, StatPoints } from '../../../battles/domain/battle-stats';
import {
	InsufficientStatPointsError,
	PokemonInBattleError,
	PokemonNotOwnedError,
} from '../../domain/errors/user-pokemon.errors';
import { UsersRepository } from '../../domain/repositories/users.repository';
import { UserPokemonWithPokemonDto } from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class AddStatPointsUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, userPokemonId: string, points: StatPoints): Promise<UserPokemonWithPokemonDto> {
		if (STAT_NAMES.every((name) => !points[name])) {
			throw new BadRequestException('Distribua ao menos um ponto');
		}
		try {
			await this.usersRepository.addStatPoints(userId, userPokemonId, points);
		} catch (error) {
			if (error instanceof PokemonNotOwnedError) {
				throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
			}
			if (error instanceof InsufficientStatPointsError) {
				throw new BadRequestException('Esse Pokémon não tem pontos suficientes para distribuir');
			}
			if (error instanceof PokemonInBattleError) {
				throw new BadRequestException('Termine a batalha da campanha antes de distribuir pontos');
			}
			throw error;
		}

		const collection = await this.usersRepository.findPokemon(userId);
		const pokemon = collection.find(({ id }) => id === userPokemonId);
		if (!pokemon) {
			throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
		}
		return Object.assign(new UserPokemonWithPokemonDto(), pokemon);
	}
}
