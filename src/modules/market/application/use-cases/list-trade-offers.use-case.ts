import { Injectable } from '@nestjs/common';
import { MARKET_LIST_LIMIT } from '../../domain/entities/market-rules';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { canAcceptTradeOffer, toTradeOfferView, TradeOfferView } from '../market-views';

@Injectable()
export class ListTradeOffersUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(userId: string): Promise<{ offers: Array<TradeOfferView & { canAccept: boolean }> }> {
		const [offers, collection] = await Promise.all([
			this.marketRepository.findOpenTradeOffers(userId, MARKET_LIST_LIMIT),
			this.marketRepository.findCollection(userId),
		]);
		return {
			offers: offers.map((offer) => ({
				...toTradeOfferView(offer),
				canAccept: canAcceptTradeOffer(offer, collection),
			})),
		};
	}

	async listMine(userId: string): Promise<{ offers: TradeOfferView[] }> {
		const offers = await this.marketRepository.findUserTradeOffers(userId, MARKET_LIST_LIMIT);
		return { offers: offers.map(toTradeOfferView) };
	}
}
