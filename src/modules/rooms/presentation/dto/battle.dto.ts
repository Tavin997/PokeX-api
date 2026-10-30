import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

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
