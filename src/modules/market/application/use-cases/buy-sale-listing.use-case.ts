import { Injectable } from '@nestjs/common';
import { UserPokemon } from '@prisma/client';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { SaleListingView, toMarketHttpException, toSaleListingView } from '../market-views';

@Injectable()
export class BuySaleListingUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(
		buyerId: string,
		listingId: string,
	): Promise<{ coins: number; listing: SaleListingView; pokemon: UserPokemon }> {
		try {
			const purchase = await this.marketRepository.buySaleListing(listingId, buyerId);
			return {
				coins: purchase.coins,
				listing: toSaleListingView(purchase.listing),
				pokemon: purchase.pokemon,
			};
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
