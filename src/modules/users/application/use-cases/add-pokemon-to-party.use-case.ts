import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
	CampaignInProgressError,
	PartyFullError,
	PokemonAlreadyInPartyError,
	PokemonNotOwnedError,
	PokemonOnMarketError,
	EvolvedPokemonPartyError,
} from '../../domain/errors/user-pokemon.errors';
import { UsersRepository } from '../../domain/repositories/users.repository';
import { UserPokemonDto } from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class AddPokemonToPartyUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string, userPokemonId: string): Promise<UserPokemonDto> {
		try {
			const capturedPokemon = await this.usersRepository.findPokemon(userId);
			if (capturedPokemon.length === 0) {
				throw new BadRequestException('Escolha um Pokémon inicial antes de montar sua party');
			}
			const pokemon = capturedPokemon.find((entry) => entry.id === userPokemonId);

			if (!pokemon) {
				throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
			}
			if (pokemon.inParty) {
				throw new BadRequestException('Esse Pokémon já está na party');
			}
			if (capturedPokemon.filter((entry) => entry.inParty).length >= 6) {
				throw new BadRequestException('A party já está cheia');
			}

			const updatedPokemon = await this.usersRepository.addPokemonToParty(userId, userPokemonId);
			return Object.assign(new UserPokemonDto(), updatedPokemon);
		} catch (error) {
			if (error instanceof PokemonNotOwnedError) {
				throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
			}
			if (error instanceof PokemonAlreadyInPartyError) {
				throw new BadRequestException('Esse Pokémon já está na party');
			}
			if (error instanceof CampaignInProgressError) {
				throw new BadRequestException('Não é possível alterar a party durante uma campanha ativa');
			}
			if (error instanceof PokemonOnMarketError) {
				throw new BadRequestException('Esse Pokémon está anunciado no mercado; cancele o anúncio antes');
			}
			if (error instanceof EvolvedPokemonPartyError) {
				throw new BadRequestException(
					'Evoluções não entram na party; evolua o Pokémon base durante a batalha',
				);
			}
			if (error instanceof PartyFullError) {
				throw new BadRequestException('A party já está cheia');
			}
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
				throw new NotFoundException('Usuário não encontrado');
			}
			throw error;
		}
	}
}
