import { Injectable, NotFoundException } from '@nestjs/common';
import { ItemView, toItemView } from '../../../items/application/item-views';
import { ItemMarketRepository } from '../../domain/repositories/item-market.repository';
import { MarketRepository } from '../../domain/repositories/market.repository';

// The game's shop: every item at a fixed price (the strongest cost much more).
@Injectable()
export class ListShopItemsUseCase {
	constructor(
		private readonly marketRepository: MarketRepository,
		private readonly itemMarketRepository: ItemMarketRepository,
	) {}

	async execute(userId: string): Promise<{ coins: number; items: Array<ItemView & { canBuy: boolean }> }> {
		const [coins, items] = await Promise.all([
			this.marketRepository.findCoins(userId),
			this.itemMarketRepository.findShopItems(),
		]);
		if (coins === null) {
			throw new NotFoundException('Usuário não encontrado');
		}
		return { coins, items: items.map((item) => ({ ...toItemView(item), canBuy: coins >= item.price })) };
	}
}
