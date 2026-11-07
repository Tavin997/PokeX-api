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
	// Sleep, poison... carried between campaign battles (null outside a campaign or when healthy).
	campaignStatus!: 'SLEEP' | 'POISON' | 'TOXIC' | 'BURN' | 'PARALYSIS' | 'FREEZE' | null;
	campaignSleepTurns!: number | null;
	// Battle attributes at the current level, set by the level formula; `hp` is the maximum HP.
	battleStats!: Record<'hp' | 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed', number>;
	// Moves used in battle (up to four, in order) and every move it has learned.
	moveIds!: number[];
	knownMoveIds!: number[];
	moves!: MoveSummaryDto[];
	knownMoves!: MoveSummaryDto[];
	heldItemId!: number | null;
	heldItem!: { id: number; name: string; displayName: string; description: string; spriteUrl: string | null } | null;
}

export class MoveSummaryDto {
	id!: number;
	name!: string;
	type!: string;
	power!: number | null;
	accuracy!: number | null;
	pp!: number | null;
	damageClass!: string;
}

export class UserPokemonWithPokemonDto extends UserPokemonDto {
	pokemon!: PokemonSummaryDto;
}

// One page of the collection (`GET /users/me/pokemon`); `total` counts every Pokémon matching the filter.
export class UserPokemonPageResponseDto {
	pokemon!: UserPokemonWithPokemonDto[];
	page!: number;
	pageSize!: number;
	total!: number;
	totalPages!: number;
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
