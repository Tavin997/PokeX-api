import { Injectable, NotFoundException } from '@nestjs/common';
import { MARKET_LIST_LIMIT } from '../../domain/entities/market-rules';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { canBuySaleListing, SaleListingView, toSaleListingView } from '../market-views';

@Injectable()
export class ListSaleListingsUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(userId: string): Promise<{
		coins: number;
		listings: Array<SaleListingView & { canBuy: boolean }>;
	}> {
		const [coins, listings, collection] = await Promise.all([
			this.marketRepository.findCoins(userId),
			this.marketRepository.findOpenSaleListings(userId, MARKET_LIST_LIMIT),
			this.marketRepository.findCollection(userId),
		]);
		if (coins === null) {
			throw new NotFoundException('Usuário não encontrado');
		}
		return {
			coins,
			listings: listings.map((listing) => ({
				...toSaleListingView(listing),
				canBuy: canBuySaleListing(listing, coins, collection),
			})),
		};
	}

	async listMine(userId: string): Promise<{ listings: SaleListingView[] }> {
		const listings = await this.marketRepository.findUserSaleListings(userId, MARKET_LIST_LIMIT);
		return { listings: listings.map(toSaleListingView) };
	}
}
