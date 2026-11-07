// How the trainer's collection (`GET /users/me/pokemon`) can be ordered: by Pokédex number, by
// rarity (common → legendary) or by level, each ascending or descending.
export const COLLECTION_SORTS = [
	'POKEDEX_ASC',
	'POKEDEX_DESC',
	'RARITY_ASC',
	'RARITY_DESC',
	'LEVEL_ASC',
	'LEVEL_DESC',
] as const;
export type CollectionSort = (typeof COLLECTION_SORTS)[number];

export const DEFAULT_COLLECTION_PAGE_SIZE = 20;
export const MAX_COLLECTION_PAGE_SIZE = 100;

// One page of the collection; `type` keeps only Pokémon of that type (either of its two).
export interface CollectionQuery {
	page: number;
	pageSize: number;
	sort: CollectionSort;
	type?: string;
}
