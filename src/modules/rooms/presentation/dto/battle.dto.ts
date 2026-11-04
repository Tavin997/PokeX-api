import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';
import { SHOP_PERKS, ShopPerk } from '../../domain/entities/campaign-perks.entity';
import { CAPTURE_BALLS, CaptureBall } from '../../domain/entities/capture-balls';

export class StartBattleDto {
	@IsString()
	@IsNotEmpty()
	userPokemonId!: string;
}

export class BattleTurnDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	moveId!: number;
}

export class CaptureBattlePokemonDto {
	// Without a body the attempt uses a Poké Ball.
	@IsOptional()
	@IsIn(CAPTURE_BALLS)
	ball?: CaptureBall;
}

export class UseBattleItemDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	itemId!: number;

	// The party Pokémon that gets it (default: the one fighting).
	@IsOptional()
	@IsString()
	@IsNotEmpty()
	userPokemonId?: string;

	// Ether / Max Ether: the move whose PP is restored.
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	moveId?: number;
}

export class ChooseShopPerkDto {
	@IsIn([...SHOP_PERKS])
	perk!: ShopPerk;

	// Required for the Rare Candy: the party Pokémon that receives it.
	@IsOptional()
	@IsString()
	@IsNotEmpty()
	userPokemonId?: string;
}
