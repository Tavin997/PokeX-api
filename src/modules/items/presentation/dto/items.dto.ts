import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class UseItemDto {
	@IsString()
	@IsNotEmpty()
	userPokemonId!: string;
}

export class SetHeldItemDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	itemId!: number;
}
