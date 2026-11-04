import {
	BadRequestException,
	ConflictException,
	HttpException,
	NotFoundException,
} from '@nestjs/common';
import {
	InsufficientCoinsError,
	ItemListingNotFoundError,
	ItemNotFoundError,
	ItemNotInBagError,
	LastPokemonError,
	MarketEntryUnavailableError,
	MarketPokemonInPartyError,
	MarketPokemonNotOwnedError,
	MarketUserNotFoundError,
	OwnMarketEntryError,
	PokemonAlreadyListedError,
	PokemonAlreadyOfferedError,
	SaleListingNotFoundError,
	TradeOfferNotFoundError,
	TradePokemonUnavailableError,
} from '../domain/errors/market.errors';
import {
	CollectionEntry,
	SaleListingWithDetails,
	TradeOfferWithDetails,
} from '../domain/repositories/market.repository';

interface SpeciesView {
	pokemonId: number;
	name: string;
	rarity: TradeOfferWithDetails['requestedPokemon']['rarity'];
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	types: unknown;
}

type MarketPokemonView = SpeciesView & { userPokemonId: string; level: number };

export interface TradeOfferView {
	id: string;
	status: TradeOfferWithDetails['status'];
	owner: { id: string; username: string };
	offeredPokemon: MarketPokemonView;
	requestedPokemon: SpeciesView;
	acceptedBy: { id: string; username: string } | null;
	createdAt: Date;
	completedAt: Date | null;
}

export interface SaleListingView {
	id: string;
	status: SaleListingWithDetails['status'];
	price: number;
	seller: { id: string; username: string };
	pokemon: MarketPokemonView;
	buyer: { id: string; username: string } | null;
	createdAt: Date;
	soldAt: Date | null;
}

function toSpeciesView(species: TradeOfferWithDetails['requestedPokemon']): SpeciesView {
	return {
		pokemonId: species.id,
		name: species.name,
		rarity: species.rarity,
		frontSpriteUrl: species.frontSpriteUrl,
		backSpriteUrl: species.backSpriteUrl,
		types: species.types,
	};
}

function toMarketPokemonView(
	pokemon: TradeOfferWithDetails['offeredPokemon'] | SaleListingWithDetails['pokemon'],
): MarketPokemonView {
	return { ...toSpeciesView(pokemon.pokemon), userPokemonId: pokemon.id, level: pokemon.level };
}

export function toTradeOfferView(offer: TradeOfferWithDetails): TradeOfferView {
	return {
		id: offer.id,
		status: offer.status,
		owner: offer.owner,
		offeredPokemon: toMarketPokemonView(offer.offeredPokemon),
		requestedPokemon: toSpeciesView(offer.requestedPokemon),
		acceptedBy: offer.acceptedBy,
		createdAt: offer.createdAt,
		completedAt: offer.completedAt,
	};
}

export function toSaleListingView(listing: SaleListingWithDetails): SaleListingView {
	return {
		id: listing.id,
		status: listing.status,
		price: listing.price,
		seller: listing.seller,
		pokemon: toMarketPokemonView(listing.pokemon),
		buyer: listing.buyer,
		createdAt: listing.createdAt,
		soldAt: listing.soldAt,
	};
}

// The trainer can accept when they hold the requested species outside the party and the market.
export function canAcceptTradeOffer(offer: TradeOfferWithDetails, collection: CollectionEntry[]): boolean {
	return collection.some(({ pokemonId, inParty, onMarket }) =>
		pokemonId === offer.requestedPokemonId && !inParty && !onMarket,
	);
}

export function canBuySaleListing(listing: SaleListingWithDetails, coins: number): boolean {
	return coins >= listing.price;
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
	if (error instanceof MarketPokemonNotOwnedError) {
		return new NotFoundException('Pokémon capturado pelo usuário não encontrado');
	}
	if (error instanceof MarketPokemonInPartyError) {
		return new BadRequestException('Remova o Pokémon da party antes de anunciá-lo');
	}
	if (error instanceof PokemonAlreadyOfferedError) {
		return new BadRequestException('Esse Pokémon já está anunciado no mercado de trocas');
	}
	if (error instanceof PokemonAlreadyListedError) {
		return new BadRequestException('Esse Pokémon já está à venda no mercado');
	}
	if (error instanceof LastPokemonError) {
		return new BadRequestException(
			'Você não pode vender nem trocar o único Pokémon que tem',
		);
	}
	if (error instanceof TradeOfferNotFoundError) {
		return new NotFoundException('Anúncio de troca não encontrado');
	}
	if (error instanceof SaleListingNotFoundError) {
		return new NotFoundException('Anúncio de venda não encontrado');
	}
	if (error instanceof MarketEntryUnavailableError) {
		return new ConflictException(error.message);
	}
	if (error instanceof OwnMarketEntryError) {
		return new BadRequestException(error.message);
	}
	if (error instanceof ItemNotFoundError) {
		return new NotFoundException('Item não encontrado na loja');
	}
	if (error instanceof ItemNotInBagError) {
		return new BadRequestException('Você não tem essa quantidade do item na mochila');
	}
	if (error instanceof ItemListingNotFoundError) {
		return new NotFoundException('Anúncio de item não encontrado');
	}
	if (error instanceof TradePokemonUnavailableError) {
		return new BadRequestException('Você não possui a espécie pedida fora da party');
	}
	return error;
}
