import { Injectable } from '@nestjs/common';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { SaleListingView, toMarketHttpException, toSaleListingView } from '../market-views';

@Injectable()
export class CancelSaleListingUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(userId: string, listingId: string): Promise<SaleListingView> {
		try {
			return toSaleListingView(await this.marketRepository.cancelSaleListing(listingId, userId));
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
