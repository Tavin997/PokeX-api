import {
	BadRequestException,
	ConflictException,
	HttpException,
	NotFoundException,
} from '@nestjs/common';
import {
	InsufficientCoinsError,
	MarketPokemonInPartyError,
	MarketPokemonNotOwnedError,
	MarketUserNotFoundError,
	OwnTradeOfferError,
	PokemonAlreadyOfferedError,
	SpeciesAlreadyOwnedError,
	TradeOfferNotFoundError,
	TradeOfferUnavailableError,
	TradePokemonUnavailableError,
} from '../domain/errors/market.errors';
import { CollectionEntry, TradeOfferWithDetails } from '../domain/repositories/market.repository';

export interface TradeOfferView {
	id: string;
	status: TradeOfferWithDetails['status'];
	owner: { id: string; username: string };
	offeredPokemon: {
		userPokemonId: string;
		pokemonId: number;
		name: string;
		frontSpriteUrl: string | null;
		backSpriteUrl: string | null;
		types: unknown;
		level: number;
	};
	requestedPokemon: {
		pokemonId: number;
		name: string;
		frontSpriteUrl: string | null;
		backSpriteUrl: string | null;
		types: unknown;
	};
	acceptedBy: { id: string; username: string } | null;
	createdAt: Date;
	completedAt: Date | null;
}

export function toTradeOfferView(offer: TradeOfferWithDetails): TradeOfferView {
	const offered = offer.offeredPokemon;
	return {
		id: offer.id,
		status: offer.status,
		owner: offer.owner,
		offeredPokemon: {
			userPokemonId: offered.id,
			pokemonId: offered.pokemon.id,
			name: offered.pokemon.name,
			frontSpriteUrl: offered.pokemon.frontSpriteUrl,
			backSpriteUrl: offered.pokemon.backSpriteUrl,
			types: offered.pokemon.types,
			level: offered.level,
		},
		requestedPokemon: {
			pokemonId: offer.requestedPokemon.id,
			name: offer.requestedPokemon.name,
			frontSpriteUrl: offer.requestedPokemon.frontSpriteUrl,
			backSpriteUrl: offer.requestedPokemon.backSpriteUrl,
			types: offer.requestedPokemon.types,
		},
		acceptedBy: offer.acceptedBy,
		createdAt: offer.createdAt,
		completedAt: offer.completedAt,
	};
}

// The trainer can accept when they hold the requested species outside the party
// and do not already own the offered species.
export function canAcceptTradeOffer(offer: TradeOfferWithDetails, collection: CollectionEntry[]): boolean {
	return (
		collection.some(({ pokemonId, inParty }) => pokemonId === offer.requestedPokemonId && !inParty) &&
		!collection.some(({ pokemonId }) => pokemonId === offer.offeredPokemon.pokemonId)
	);
}

export function toMarketHttpException(error: unknown): unknown {
	if (error instanceof HttpException) {
		return error;
	}
	if (error instanceof MarketUserNotFoundError) {
		return new NotFoundException('Usuário não encontrado');
	}
	if (error instanceof InsufficientCoinsError) {
		return new BadRequestException('Moedas insuficientes para esta compra');
	}
	if (error instanceof SpeciesAlreadyOwnedError) {
		return new BadRequestException('Você já possui um Pokémon dessa espécie');
	}
	if (error instanceof MarketPokemonNotOwnedError) {
		return new NotFoundException('Pokémon capturado pelo usuário não encontrado');
	}
	if (error instanceof MarketPokemonInPartyError) {
		return new BadRequestException('Remova o Pokémon da party antes de anunciá-lo');
	}
	if (error instanceof PokemonAlreadyOfferedError) {
		return new BadRequestException('Esse Pokémon já está anunciado no mercado de trocas');
	}
	if (error instanceof TradeOfferNotFoundError) {
		return new NotFoundException('Anúncio de troca não encontrado');
	}
	if (error instanceof TradeOfferUnavailableError) {
		return new ConflictException(error.message);
	}
	if (error instanceof OwnTradeOfferError) {
		return new BadRequestException('Você não pode aceitar o próprio anúncio');
	}
	if (error instanceof TradePokemonUnavailableError) {
		return new BadRequestException('Você não possui a espécie pedida fora da party');
	}
	return error;
}
