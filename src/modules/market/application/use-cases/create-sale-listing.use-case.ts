import { Injectable } from '@nestjs/common';
import { MarketRepository } from '../../domain/repositories/market.repository';
import { SaleListingView, toMarketHttpException, toSaleListingView } from '../market-views';

@Injectable()
export class CreateSaleListingUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(userId: string, userPokemonId: string, price: number): Promise<SaleListingView> {
		try {
			return toSaleListingView(
				await this.marketRepository.createSaleListing(userId, userPokemonId, price),
			);
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
