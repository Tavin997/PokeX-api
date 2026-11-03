import { Injectable } from '@nestjs/common';
import { UserPokemon } from '@prisma/client';
import { hideEvolutionLevels } from '../../../users/domain/entities/hidden-evolution-levels';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { SaleListingView, toMarketHttpException, toSaleListingView } from '../market-views';

@Injectable()
export class BuySaleListingUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(
		buyerId: string,
		listingId: string,
	): Promise<{ coins: number; listing: SaleListingView; pokemon: Omit<UserPokemon, 'firstEvolutionLevel' | 'secondEvolutionLevel'> }> {
		try {
			const purchase = await this.marketRepository.buySaleListing(listingId, buyerId);
			return {
				coins: purchase.coins,
				listing: toSaleListingView(purchase.listing),
				pokemon: hideEvolutionLevels(purchase.pokemon),
			};
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
