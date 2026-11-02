import { Injectable, NotFoundException } from '@nestjs/common';
import { calculatePokemonPrice, MARKET_POKEMON_LEVEL } from '../../domain/entities/market-pricing';
import { MarketRepository, PokemonPurchase } from '../../domain/repositories/market.repository';
import { toMarketHttpException } from '../market-views';

@Injectable()
export class PurchaseMarketPokemonUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(userId: string, pokemonId: number): Promise<PokemonPurchase> {
		const species = await this.marketRepository.findShopPokemonById(pokemonId);
		if (!species) {
			throw new NotFoundException('Pokémon não encontrado');
		}
		try {
			return await this.marketRepository.purchasePokemon(
				userId,
				pokemonId,
				calculatePokemonPrice(species.baseExperience),
				MARKET_POKEMON_LEVEL,
			);
		} catch (error) {
			throw toMarketHttpException(error);
		}
	}
}
