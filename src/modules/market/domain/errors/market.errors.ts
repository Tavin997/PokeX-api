export class MarketUserNotFoundError extends Error {}

export class InsufficientCoinsError extends Error {}

export class SpeciesAlreadyOwnedError extends Error {}

export class MarketPokemonNotOwnedError extends Error {}

export class MarketPokemonInPartyError extends Error {}

export class PokemonAlreadyOfferedError extends Error {}

export class TradeOfferNotFoundError extends Error {}

export class TradeOfferUnavailableError extends Error {
	constructor(message: string) {
		super(message);
	}
}

export class OwnTradeOfferError extends Error {}

export class TradePokemonUnavailableError extends Error {}
