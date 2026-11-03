import { Injectable } from '@nestjs/common';
import { UserPokemon } from '@prisma/client';
import { hideEvolutionLevels } from '../../../users/domain/entities/hidden-evolution-levels';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { toMarketHttpException, toTradeOfferView, TradeOfferView } from '../market-views';

@Injectable()
export class AcceptTradeOfferUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(
		userId: string,
		offerId: string,
		userPokemonId: string | null,
	): Promise<{ offer: TradeOfferView; receivedPokemon: Omit<UserPokemon, 'firstEvolutionLevel' | 'secondEvolutionLevel'> }> {
		try {
			const completion = await this.marketRepository.acceptTradeOffer(offerId, userId, userPokemonId);
			return { offer: toTradeOfferView(completion.offer), receivedPokemon: hideEvolutionLevels(completion.receivedPokemon) };
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
