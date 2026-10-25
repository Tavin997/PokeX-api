export class BasicPokemonDto {
	id!: number;
	name!: string;
	frontSpriteUrl!: string | null;
	backSpriteUrl!: string | null;
	types!: unknown;
	stats!: unknown;
}
