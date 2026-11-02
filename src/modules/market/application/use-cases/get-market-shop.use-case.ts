import { Injectable, NotFoundException } from '@nestjs/common';
import { calculatePokemonPrice, MARKET_POKEMON_LEVEL } from '../../domain/entities/market-pricing';
import { MarketRepository } from '../../domain/repositories/market.repository';

export interface MarketShopResponse {
	coins: number;
	items: Array<{
		type: 'POKEMON';
		pokemonId: number;
		name: string;
		frontSpriteUrl: string | null;
		backSpriteUrl: string | null;
		types: unknown;
		level: number;
		price: number;
		owned: boolean;
	}>;
}

@Injectable()
export class GetMarketShopUseCase {
	constructor(private readonly marketRepository: MarketRepository) {}

	async execute(userId: string): Promise<MarketShopResponse> {
		const [coins, species, collection] = await Promise.all([
			this.marketRepository.findCoins(userId),
			this.marketRepository.findShopPokemon(),
			this.marketRepository.findCollection(userId),
		]);
		if (coins === null) {
			throw new NotFoundException('Usuário não encontrado');
		}
		const ownedSpecies = new Set(collection.map(({ pokemonId }) => pokemonId));

		return {
			coins,
			items: species.map((pokemon) => ({
				type: 'POKEMON',
				pokemonId: pokemon.id,
				name: pokemon.name,
				frontSpriteUrl: pokemon.frontSpriteUrl,
				backSpriteUrl: pokemon.backSpriteUrl,
				types: pokemon.types,
				level: MARKET_POKEMON_LEVEL,
				price: calculatePokemonPrice(pokemon.baseExperience),
				owned: ownedSpecies.has(pokemon.id),
			})),
		};
	}
}
