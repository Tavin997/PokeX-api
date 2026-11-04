import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';
import { MAX_ITEM_QUANTITY, MAX_SALE_PRICE, MIN_SALE_PRICE } from '../../domain/entities/market-rules';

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

export class BuyShopItemDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	itemId!: number;

	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(MAX_ITEM_QUANTITY)
	quantity!: number;
}

export class CreateItemListingDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	itemId!: number;

	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(MAX_ITEM_QUANTITY)
	quantity!: number;

	// Price of the whole lot.
	@Type(() => Number)
	@IsInt()
	@Min(MIN_SALE_PRICE)
	@Max(MAX_SALE_PRICE)
	price!: number;
}
