import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class AssignStarterPokemonDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	pokemonId!: number;
}