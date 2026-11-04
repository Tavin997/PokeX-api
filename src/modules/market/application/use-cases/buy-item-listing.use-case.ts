import { Injectable } from '@nestjs/common';
import { ItemMarketRepository } from '../../domain/repositories/item-market.repository';
import { ItemListingView, toItemListingView } from '../item-market-views';
import { toMarketHttpException } from '../market-views';

@Injectable()
export class BuyItemListingUseCase {
	constructor(private readonly itemMarketRepository: ItemMarketRepository) {}

	async execute(buyerId: string, listingId: string): Promise<{ coins: number; listing: ItemListingView }> {
		try {
			const purchase = await this.itemMarketRepository.buyItemListing(listingId, buyerId);
			return { coins: purchase.coins, listing: toItemListingView(purchase.listing) };
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
