export class PokemonSummaryDto {
	id!: number;
	name!: string;
	frontSpriteUrl!: string | null;
	backSpriteUrl!: string | null;
	types!: unknown;
	stats!: unknown;
}

export class UserPokemonDto {
	id!: string;
	userId!: string;
	pokemonId!: number;
	inParty!: boolean;
	partySlot!: number | null;
	experience!: number;
	level!: number;
	currentHp!: number | null;
}

export class UserPokemonWithPokemonDto extends UserPokemonDto {
	pokemon!: PokemonSummaryDto;
}

export class UserPokemonCollectionResponseDto {
	pokemon!: UserPokemonWithPokemonDto[];
}

export class UserPartyResponseDto {
	party!: UserPokemonWithPokemonDto[];
}

export class PokedexEntryDto {
	pokemonId!: number;
	name!: string;
	frontSpriteUrl!: string | null;
	backSpriteUrl!: string | null;
	types!: unknown;
	stats!: unknown;
	seen!: boolean;
	caught!: boolean;
}
