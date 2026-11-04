import { Item, Prisma } from '@prisma/client';

const userSummarySelect = { id: true, username: true } as const;

export const itemListingInclude = {
	seller: { select: userSummarySelect },
	buyer: { select: userSummarySelect },
	item: true,
} satisfies Prisma.ItemListingInclude;

export type ItemListingWithDetails = Prisma.ItemListingGetPayload<{ include: typeof itemListingInclude }>;

export interface ShopPurchase {
	coins: number;
	item: Item;
	// How many of the item the bag holds now.
	quantity: number;
}

export interface ItemListingPurchase {
	coins: number;
	listing: ItemListingWithDetails;
}

// The game's shop (fixed prices, it never runs out) and the lots of items trainers sell each other.
export abstract class ItemMarketRepository {
	abstract findShopItems(): Promise<Item[]>;

	abstract buyShopItem(userId: string, itemId: number, quantity: number): Promise<ShopPurchase>;

	abstract findOpenItemListings(excludingUserId: string, limit: number): Promise<ItemListingWithDetails[]>;

	abstract findUserItemListings(userId: string, limit: number): Promise<ItemListingWithDetails[]>;

	// The lot leaves the bag while the listing is open.
	abstract createItemListing(userId: string, itemId: number, quantity: number, price: number): Promise<ItemListingWithDetails>;

	abstract buyItemListing(listingId: string, buyerId: string): Promise<ItemListingPurchase>;

	// The lot goes back to the seller's bag.
	abstract cancelItemListing(listingId: string, userId: string): Promise<ItemListingWithDetails>;
}
