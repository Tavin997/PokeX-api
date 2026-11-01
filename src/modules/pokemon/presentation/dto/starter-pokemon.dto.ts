export class PokemonSpeciesDto {
	id!: number;
	name!: string;
	frontSpriteUrl!: string | null;
	backSpriteUrl!: string | null;
	types!: unknown;
	stats!: unknown;
}

export class BasicPokemonDto extends PokemonSpeciesDto {
	evolutions!: PokemonSpeciesDto[];
}
