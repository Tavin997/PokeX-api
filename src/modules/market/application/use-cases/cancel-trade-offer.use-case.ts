import { Injectable } from '@nestjs/common';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { toMarketHttpException, toTradeOfferView, TradeOfferView } from '../market-views';

@Injectable()
export class CancelTradeOfferUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(userId: string, offerId: string): Promise<TradeOfferView> {
		try {
			return toTradeOfferView(await this.marketRepository.cancelTradeOffer(offerId, userId));
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
