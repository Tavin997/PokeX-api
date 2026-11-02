import { Injectable, NotFoundException } from '@nestjs/common';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { toMarketHttpException, toTradeOfferView, TradeOfferView } from '../market-views';

@Injectable()
export class CreateTradeOfferUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(userId: string, userPokemonId: string, requestedPokemonId: number): Promise<TradeOfferView> {
		if (!(await this.marketRepository.findShopPokemonById(requestedPokemonId))) {
			throw new NotFoundException('Espécie pedida não encontrada');
		}
		try {
			return toTradeOfferView(
				await this.marketRepository.createTradeOffer(userId, userPokemonId, requestedPokemonId),
			);
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
