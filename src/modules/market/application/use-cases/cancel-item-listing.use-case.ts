import { Injectable } from '@nestjs/common';
import { ItemMarketRepository } from '../../domain/repositories/item-market.repository';
import { ItemListingView, toItemListingView } from '../item-market-views';
import { toMarketHttpException } from '../market-views';

@Injectable()
export class CancelItemListingUseCase {
	constructor(private readonly itemMarketRepository: ItemMarketRepository) {}

	async execute(userId: string, listingId: string): Promise<ItemListingView> {
		try {
			return toItemListingView(await this.itemMarketRepository.cancelItemListing(listingId, userId));
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
