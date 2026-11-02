export class MarketUserNotFoundError extends Error {}

export class InsufficientCoinsError extends Error {}

export class SpeciesAlreadyOwnedError extends Error {}

export class MarketPokemonNotOwnedError extends Error {}

export class MarketPokemonInPartyError extends Error {}

export class PokemonAlreadyOfferedError extends Error {}

export class PokemonAlreadyListedError extends Error {}

export class LastBasePokemonError extends Error {}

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
