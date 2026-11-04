import { Injectable } from '@nestjs/common';
import { ItemsRepository } from '../../domain/repositories/items.repository';
import { ItemView, toItemView } from '../item-views';

export interface BagEntryView {
	item: ItemView;
	quantity: number;
	// Stones and TMs/HMs: the trainer's Pokémon they work on now.
	compatiblePokemonIds: string[];
}

@Injectable()
export class GetBagUseCase {
	constructor(private readonly itemsRepository: ItemsRepository) {}

	async execute(userId: string): Promise<{ items: BagEntryView[] }> {
		const bag = await this.itemsRepository.findBag(userId);
		return {
			items: bag.map(({ item, quantity, compatiblePokemonIds }) => ({
				item: toItemView(item),
				quantity,
				compatiblePokemonIds,
			})),
		};
	}
}
