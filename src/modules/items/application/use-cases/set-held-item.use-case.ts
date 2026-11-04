import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ItemsRepository } from '../../domain/repositories/items.repository';
import { ItemView, toItemView } from '../item-views';

// A Pokémon holds one item (it goes with the Pokémon if it is sold or traded).
@Injectable()
export class SetHeldItemUseCase {
	constructor(private readonly itemsRepository: ItemsRepository) {}

	async execute(
		userId: string,
		userPokemonId: string,
		itemId: number | null,
	): Promise<{ userPokemonId: string; heldItem: ItemView | null }> {
		const result = await this.itemsRepository.setHeldItem(userId, userPokemonId, itemId);
		switch (result.status) {
			case 'UPDATED':
				return {
					userPokemonId: result.pokemon.id,
					heldItem: result.pokemon.heldItem ? toItemView(result.pokemon.heldItem) : null,
				};
			case 'POKEMON_NOT_OWNED':
				throw new NotFoundException('Pokémon capturado pelo usuário não encontrado');
			case 'NOT_HELD_ITEM':
				throw new BadRequestException('Esse item não pode ser segurado');
			case 'NOT_IN_BAG':
				throw new BadRequestException('Você não tem esse item');
			case 'BATTLE_IN_PROGRESS':
				throw new BadRequestException('Não dá para trocar o item segurado durante uma batalha');
		}
	}
}
