import { Item, UserPokemon } from '@prisma/client';
import { LearnedMoveEvent, PokemonEvolutionEvent } from '../../../pokemon/domain/entities/pokemon-progress';

export interface BagEntry {
	item: Item;
	quantity: number;
	// Stones and TMs/HMs: the trainer's Pokémon they work on now.
	compatiblePokemonIds: string[];
}

export type ItemUseResult =
	| { status: 'USED'; pokemon: UserPokemon; evolutions: PokemonEvolutionEvent[]; learnedMoves: LearnedMoveEvent[] }
	| { status: 'NOT_IN_BAG' }
	| { status: 'POKEMON_NOT_OWNED' }
	// Balls, held items and battle-only items are not used from the bag.
	| { status: 'NOT_USABLE' }
	| { status: 'BATTLE_IN_PROGRESS' }
	| { status: 'NO_EFFECT' }
	| { status: 'MAX_LEVEL' }
	| { status: 'NOT_COMPATIBLE' }
	| { status: 'ALREADY_KNOWN' };

export type HeldItemResult =
	| { status: 'UPDATED'; pokemon: UserPokemon & { heldItem: Item | null } }
	| { status: 'NOT_IN_BAG' }
	| { status: 'NOT_HELD_ITEM' }
	| { status: 'POKEMON_NOT_OWNED' }
	| { status: 'BATTLE_IN_PROGRESS' };

export abstract class ItemsRepository {
	abstract findBag(userId: string): Promise<BagEntry[]>;

	// Uses one item of the bag on a Pokémon of the trainer, outside a battle.
	abstract useItem(userId: string, itemId: number, userPokemonId: string): Promise<ItemUseResult>;

	// Gives the Pokémon an item from the bag (null takes it back); the previous one returns to the bag.
	abstract setHeldItem(userId: string, userPokemonId: string, itemId: number | null): Promise<HeldItemResult>;
}
