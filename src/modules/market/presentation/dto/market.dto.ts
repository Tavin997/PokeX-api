import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';
import { MAX_SALE_PRICE, MIN_SALE_PRICE } from '../../domain/entities/market-rules';

export class CreateSaleListingDto {
	@IsString()
	@IsNotEmpty()
	userPokemonId!: string;

	@Type(() => Number)
	@IsInt()
	@Min(MIN_SALE_PRICE)
	@Max(MAX_SALE_PRICE)
	price!: number;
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
