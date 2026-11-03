import { Pokemon, Prisma, UserPokemon } from '@prisma/client';

export type MarketSpecies = Pick<Pokemon, 'id' | 'name' | 'rarity' | 'frontSpriteUrl' | 'backSpriteUrl' | 'types'>;

const speciesSelect = {
	id: true,
	name: true,
	rarity: true,
	frontSpriteUrl: true,
	backSpriteUrl: true,
	types: true,
} as const;

const userSummarySelect = { id: true, username: true } as const;

export const tradeOfferInclude = {
	owner: { select: userSummarySelect },
	acceptedBy: { select: userSummarySelect },
	offeredPokemon: { include: { pokemon: { select: speciesSelect } } },
	requestedPokemon: { select: speciesSelect },
} satisfies Prisma.TradeOfferInclude;

export const saleListingInclude = {
	seller: { select: userSummarySelect },
	buyer: { select: userSummarySelect },
	pokemon: { include: { pokemon: { select: speciesSelect } } },
} satisfies Prisma.SaleListingInclude;

export type TradeOfferWithDetails = Prisma.TradeOfferGetPayload<{ include: typeof tradeOfferInclude }>;

export type SaleListingWithDetails = Prisma.SaleListingGetPayload<{ include: typeof saleListingInclude }>;

export interface CollectionEntry {
	id: string;
	pokemonId: number;
	inParty: boolean;
	// Announced in an open sale or trade.
	onMarket: boolean;
}

export interface TradeCompletion {
	offer: TradeOfferWithDetails;
	receivedPokemon: UserPokemon;
}

export interface SalePurchase {
	coins: number;
	listing: SaleListingWithDetails;
	pokemon: UserPokemon;
}

export abstract class MarketRepository {
	abstract findCoins(userId: string): Promise<number | null>;

	abstract findSpecies(pokemonId: number): Promise<MarketSpecies | null>;

	abstract findCollection(userId: string): Promise<CollectionEntry[]>;

	abstract findOpenSaleListings(excludingUserId: string, limit: number): Promise<SaleListingWithDetails[]>;

	abstract findUserSaleListings(userId: string, limit: number): Promise<SaleListingWithDetails[]>;

	abstract createSaleListing(
		userId: string,
		userPokemonId: string,
		price: number,
	): Promise<SaleListingWithDetails>;

	abstract buySaleListing(listingId: string, buyerId: string): Promise<SalePurchase>;

	abstract cancelSaleListing(listingId: string, userId: string): Promise<SaleListingWithDetails>;

	abstract findOpenTradeOffers(excludingUserId: string, limit: number): Promise<TradeOfferWithDetails[]>;

	abstract findUserTradeOffers(userId: string, limit: number): Promise<TradeOfferWithDetails[]>;

	abstract createTradeOffer(
		userId: string,
		userPokemonId: string,
		requestedPokemonId: number,
	): Promise<TradeOfferWithDetails>;

	abstract acceptTradeOffer(
		offerId: string,
		userId: string,
		userPokemonId: string | null,
	): Promise<TradeCompletion>;

	abstract cancelTradeOffer(offerId: string, userId: string): Promise<TradeOfferWithDetails>;
}
