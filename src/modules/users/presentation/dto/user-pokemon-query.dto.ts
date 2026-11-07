import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { POKEMON_TYPES } from '../../../battles/domain/type-chart';
import {
	COLLECTION_SORTS,
	CollectionSort,
	DEFAULT_COLLECTION_PAGE_SIZE,
	MAX_COLLECTION_PAGE_SIZE,
} from '../../domain/entities/collection-query';

export class UserPokemonQueryDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	page = 1;

	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(MAX_COLLECTION_PAGE_SIZE)
	pageSize = DEFAULT_COLLECTION_PAGE_SIZE;

	@Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase() : value))
	@IsIn(COLLECTION_SORTS)
	sort: CollectionSort = 'POKEDEX_ASC';

	@IsOptional()
	@Transform(({ value }) => (typeof value === 'string' ? value.toLowerCase() : value))
	@IsIn(POKEMON_TYPES)
	type?: string;
}
