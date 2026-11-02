import { PokemonSpeciesDto } from '../../../pokemon/presentation/dto/starter-pokemon.dto';

export class PokemonSummaryDto {
	id!: number;
	name!: string;
	frontSpriteUrl!: string | null;
	backSpriteUrl!: string | null;
	types!: unknown;
	stats!: unknown;
	isEvolution!: boolean;
	evolutions!: PokemonSpeciesDto[];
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
	campaignFormId!: number | null;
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
	evolutions!: PokemonSpeciesDto[];
	seen!: boolean;
	caught!: boolean;
}
