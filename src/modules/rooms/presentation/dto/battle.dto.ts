import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';
import { SHOP_PERKS, ShopPerk } from '../../domain/entities/campaign-perks.entity';
import { CaptureBall } from '../../domain/repositories/user-map.repository';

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
	@IsIn(['POKE_BALL', 'GREAT_BALL', 'MASTER_BALL'])
	ball?: CaptureBall;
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
