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
	// Sleep, poison... carried between campaign battles (null outside a campaign or when healthy).
	campaignStatus!: 'SLEEP' | 'POISON' | 'TOXIC' | 'BURN' | 'PARALYSIS' | 'FREEZE' | null;
	campaignSleepTurns!: number | null;
	// Battle attributes at the current level and form; `hp` is the maximum HP.
	battleStats!: Record<'hp' | 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed', number>;
	// Points applied to each attribute and the ones still free to distribute.
	statPoints!: Partial<Record<'hp' | 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed', number>>;
	availableStatPoints!: number;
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
