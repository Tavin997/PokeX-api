import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { UserPokemon } from '@prisma/client';
import { LearnedMoveEvent, PokemonEvolutionEvent } from '../../../pokemon/domain/entities/pokemon-progress';
import { hideEvolutionLevels } from '../../../users/domain/entities/hidden-evolution-levels';
import { ItemsRepository } from '../../domain/repositories/items.repository';

export interface ItemUseResponse {
	pokemon: Omit<UserPokemon, 'firstEvolutionLevel' | 'secondEvolutionLevel'>;
	evolutions: PokemonEvolutionEvent[];
	learnedMoves: LearnedMoveEvent[];
}

// Remédios (in the campaign, outside a battle), Rare Candy, stones and TMs/HMs.
@Injectable()
export class UseItemUseCase {
	constructor(private readonly itemsRepository: ItemsRepository) {}

	async execute(userId: string, itemId: number, userPokemonId: string): Promise<ItemUseResponse> {
		const result = await this.itemsRepository.useItem(userId, itemId, userPokemonId);
		switch (result.status) {
			case 'USED':
				return {
					pokemon: hideEvolutionLevels(result.pokemon),
					evolutions: result.evolutions,
					learnedMoves: result.learnedMoves,
				};
			case 'NOT_IN_BAG':
				throw new BadRequestException('Você não tem esse item');
			case 'POKEMON_NOT_OWNED':
				throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
			case 'NOT_USABLE':
				throw new BadRequestException('Esse item não é usado assim: Poké Bolas na captura, itens de batalha na batalha e itens de segurar com o Pokémon');
			case 'BATTLE_IN_PROGRESS':
				throw new BadRequestException('Há uma batalha em andamento: use o item pela batalha');
			case 'NO_EFFECT':
				throw new BadRequestException('Esse item não teria efeito nesse Pokémon');
			case 'MAX_LEVEL':
				throw new BadRequestException('Esse Pokémon já está no nível máximo');
			case 'NOT_COMPATIBLE':
				throw new BadRequestException('Esse item não funciona nesse Pokémon');
			case 'ALREADY_KNOWN':
				throw new BadRequestException('Esse Pokémon já conhece esse golpe');
		}
	}
}
