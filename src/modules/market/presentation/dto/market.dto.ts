import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class PurchaseMarketItemDto {
	@IsIn(['POKEMON'])
	type!: 'POKEMON';

	@Type(() => Number)
	@IsInt()
	@Min(1)
	pokemonId!: number;
}

export class CreateTradeOfferDto {
	@IsString()
	@IsNotEmpty()
	userPokemonId!: string;

	@Type(() => Number)
	@IsInt()
	@Min(1)
	requestedPokemonId!: number;
}

export class AcceptTradeOfferDto {
	@IsOptional()
	@IsString()
	@IsNotEmpty()
	userPokemonId?: string;
}
