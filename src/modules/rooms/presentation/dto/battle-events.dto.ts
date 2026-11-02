import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Length, Matches, Min } from 'class-validator';

export class BattleRoomDto {
	@IsString()
	@Length(6, 6)
	@Matches(/^\d{6}$/)
	code!: string;
}

export class SelectBattlePokemonDto extends BattleRoomDto {
	@IsString()
	@IsNotEmpty()
	userPokemonId!: string;
}

export class ChooseBattleMoveDto extends BattleRoomDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	moveId!: number;
}
