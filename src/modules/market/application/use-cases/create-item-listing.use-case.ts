import { Injectable } from '@nestjs/common';
import { ItemMarketRepository } from '../../domain/repositories/item-market.repository';
import { ItemListingView, toItemListingView } from '../item-market-views';
import { toMarketHttpException } from '../market-views';

@Injectable()
export class CreateItemListingUseCase {
	constructor(private readonly itemMarketRepository: ItemMarketRepository) {}

	async execute(userId: string, itemId: number, quantity: number, price: number): Promise<ItemListingView> {
		try {
			return toItemListingView(await this.itemMarketRepository.createItemListing(userId, itemId, quantity, price));
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
