import { Injectable, NotFoundException } from '@nestjs/common';
import { MARKET_LIST_LIMIT } from '../../domain/entities/market-rules';
import { ItemMarketRepository } from '../../domain/repositories/item-market.repository';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { ItemListingView, toItemListingView } from '../item-market-views';

@Injectable()
export class ListItemListingsUseCase {
	constructor(
		private readonly marketRepository: MarketRepository,
		private readonly itemMarketRepository: ItemMarketRepository,
	) {}

	async execute(userId: string): Promise<{ coins: number; listings: Array<ItemListingView & { canBuy: boolean }> }> {
		const [coins, listings] = await Promise.all([
			this.marketRepository.findCoins(userId),
			this.itemMarketRepository.findOpenItemListings(userId, MARKET_LIST_LIMIT),
		]);
		if (coins === null) {
			throw new NotFoundException('Usuário não encontrado');
		}
		return {
			coins,
			listings: listings.map((listing) => ({ ...toItemListingView(listing), canBuy: coins >= listing.price })),
		};
	}

	async listMine(userId: string): Promise<{ listings: ItemListingView[] }> {
		const listings = await this.itemMarketRepository.findUserItemListings(userId, MARKET_LIST_LIMIT);
		return { listings: listings.map(toItemListingView) };
	}
}
