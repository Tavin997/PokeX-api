import { Pokemon, Prisma, UserPokemon } from '@prisma/client';

export type ShopPokemon = Pick<
	Pokemon,
	'id' | 'name' | 'frontSpriteUrl' | 'backSpriteUrl' | 'types' | 'baseExperience'
>;

export const tradeOfferInclude = {
	owner: { select: { id: true, username: true } },
	acceptedBy: { select: { id: true, username: true } },
	offeredPokemon: {
		include: {
			pokemon: { select: { id: true, name: true, frontSpriteUrl: true, backSpriteUrl: true, types: true } },
		},
	},
	requestedPokemon: {
		select: { id: true, name: true, frontSpriteUrl: true, backSpriteUrl: true, types: true },
	},
} satisfies Prisma.TradeOfferInclude;

export type TradeOfferWithDetails = Prisma.TradeOfferGetPayload<{ include: typeof tradeOfferInclude }>;

export interface CollectionEntry {
	id: string;
	pokemonId: number;
	inParty: boolean;
}

export interface PokemonPurchase {
	coins: number;
	pokemon: UserPokemon;
}

export interface TradeCompletion {
	offer: TradeOfferWithDetails;
	receivedPokemon: UserPokemon;
}

export abstract class MarketRepository {
	abstract findCoins(userId: string): Promise<number | null>;

	abstract findShopPokemon(): Promise<ShopPokemon[]>;

	abstract findShopPokemonById(pokemonId: number): Promise<ShopPokemon | null>;

	abstract findCollection(userId: string): Promise<CollectionEntry[]>;

	abstract purchasePokemon(
		userId: string,
		pokemonId: number,
		price: number,
		level: number,
	): Promise<PokemonPurchase>;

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
