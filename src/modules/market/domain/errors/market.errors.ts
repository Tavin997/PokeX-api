export class MarketUserNotFoundError extends Error {}

export class InsufficientCoinsError extends Error {}

export class MarketPokemonNotOwnedError extends Error {}

export class MarketPokemonInPartyError extends Error {}

export class PokemonAlreadyOfferedError extends Error {}

export class PokemonAlreadyListedError extends Error {}

export class LastPokemonError extends Error {}

export class TradeOfferNotFoundError extends Error {}

export class SaleListingNotFoundError extends Error {}

export class MarketEntryUnavailableError extends Error {
	constructor(message: string) {
		super(message);
	}
}

export class OwnMarketEntryError extends Error {
	constructor(message: string) {
		super(message);
	}
}

export class TradePokemonUnavailableError extends Error {}

export class ItemNotFoundError extends Error {}

export class ItemNotInBagError extends Error {}

export class ItemListingNotFoundError extends Error {}
