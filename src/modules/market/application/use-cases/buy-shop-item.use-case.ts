import { Injectable } from '@nestjs/common';
import { ItemView, toItemView } from '../../../items/application/item-views';
import { ItemMarketRepository } from '../../domain/repositories/item-market.repository';
import { toMarketHttpException } from '../market-views';

@Injectable()
export class BuyShopItemUseCase {
	constructor(private readonly itemMarketRepository: ItemMarketRepository) {}

	// `quantity`: how many of the item the bag holds after the purchase.
	async execute(userId: string, itemId: number, quantity: number): Promise<{ coins: number; item: ItemView; quantity: number }> {
		try {
			const purchase = await this.itemMarketRepository.buyShopItem(userId, itemId, quantity);
			return { coins: purchase.coins, item: toItemView(purchase.item), quantity: purchase.quantity };
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
