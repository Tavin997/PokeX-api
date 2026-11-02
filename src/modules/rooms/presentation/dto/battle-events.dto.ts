import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';
import { RoomCodeDto } from './room-code.dto';

export class SelectBattlePokemonDto extends RoomCodeDto {
	@IsString()
	@IsNotEmpty()
	userPokemonId!: string;
}

export class ChooseBattleMoveDto extends RoomCodeDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	moveId!: number;
}

export class EvolveBattlePokemonEventDto extends RoomCodeDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(151)
	pokemonId!: number;
}
