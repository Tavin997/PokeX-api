import { Item } from '@prisma/client';
import { readItemEffect, ItemEffect } from '../domain/entities/item-effect';

export interface ItemView {
	id: number;
	name: string;
	displayName: string;
	category: Item['category'];
	// Price at the game's shop, in coins.
	price: number;
	description: string;
	spriteUrl: string | null;
	effect: ItemEffect | null;
}

export function toItemView(item: Item): ItemView {
	return {
		id: item.id,
		name: item.name,
		displayName: item.displayName,
		category: item.category,
		price: item.price,
		description: item.description,
		spriteUrl: item.spriteUrl,
		effect: readItemEffect(item.effect),
	};
}
