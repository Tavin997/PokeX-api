import { Injectable } from '@nestjs/common';
import { Prisma, SaleListingStatus, TradeOfferStatus, UserPokemon } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	InsufficientCoinsError,
	LastBasePokemonError,
	MarketEntryUnavailableError,
	MarketPokemonInPartyError,
	MarketPokemonNotOwnedError,
	MarketUserNotFoundError,
	OwnMarketEntryError,
	PokemonAlreadyListedError,
	PokemonAlreadyOfferedError,
	SaleListingNotFoundError,
	SpeciesAlreadyOwnedError,
	TradeOfferNotFoundError,
	TradePokemonUnavailableError,
} from '../../domain/errors/market.errors';
import {
	CollectionEntry,
	MarketRepository,
	MarketSpecies,
	saleListingInclude,
	SaleListingWithDetails,
	SalePurchase,
	TradeCompletion,
	tradeOfferInclude,
	TradeOfferWithDetails,
} from '../../domain/repositories/market.repository';

@Injectable()
export class PrismaMarketRepository implements MarketRepository {
	constructor(private readonly prisma: PrismaService) {}

	async findCoins(userId: string): Promise<number | null> {
		const user = await this.prisma.user.findUnique({
			where: { id: userId },
			select: { coins: true },
		});
		return user?.coins ?? null;
	}

	findSpecies(pokemonId: number): Promise<MarketSpecies | null> {
		return this.prisma.pokemon.findUnique({
			where: { id: pokemonId },
			select: { id: true, name: true, rarity: true, frontSpriteUrl: true, backSpriteUrl: true, types: true },
		});
	}

	findCollection(userId: string): Promise<CollectionEntry[]> {
		return this.prisma.userPokemon.findMany({
			where: { userId },
			select: { id: true, pokemonId: true, inParty: true },
		});
	}

	findOpenSaleListings(excludingUserId: string, limit: number): Promise<SaleListingWithDetails[]> {
		return this.prisma.saleListing.findMany({
			where: { status: SaleListingStatus.OPEN, sellerId: { not: excludingUserId } },
			include: saleListingInclude,
			orderBy: { createdAt: 'desc' },
			take: limit,
		});
	}

	findUserSaleListings(userId: string, limit: number): Promise<SaleListingWithDetails[]> {
		return this.prisma.saleListing.findMany({
			where: { OR: [{ sellerId: userId }, { buyerId: userId }] },
			include: saleListingInclude,
			orderBy: { createdAt: 'desc' },
			take: limit,
		});
	}

	createSaleListing(
		userId: string,
		userPokemonId: string,
		price: number,
	): Promise<SaleListingWithDetails> {
		return this.prisma.$transaction(async (transaction) => {
			await this.lockUser(transaction, userId);
			await this.requireTradablePokemon(transaction, userId, userPokemonId);

			// Selling the whole collection would let the trainer pick a new starter and sell it again.
			if (!(await this.keepsBasePokemon(transaction, userId, userPokemonId))) {
				throw new LastBasePokemonError();
			}

			return transaction.saleListing.create({
				data: { sellerId: userId, userPokemonId, price },
				include: saleListingInclude,
			});
		});
	}

	buySaleListing(listingId: string, buyerId: string): Promise<SalePurchase> {
		return this.prisma.$transaction(async (transaction) => {
			const lockedListings = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM sale_listings WHERE id = ${listingId} FOR UPDATE
			`;
			if (lockedListings.length === 0) {
				throw new SaleListingNotFoundError();
			}
			const listing = await transaction.saleListing.findUniqueOrThrow({ where: { id: listingId } });
			if (listing.status !== SaleListingStatus.OPEN) {
				throw new MarketEntryUnavailableError('Este Pokémon não está mais à venda');
			}
			if (listing.sellerId === buyerId) {
				throw new OwnMarketEntryError('Você não pode comprar o próprio anúncio');
			}

			const lockedUsers = await this.lockUsersInOrder(transaction, [listing.sellerId, buyerId]);
			const pokemon = await transaction.userPokemon.findUnique({ where: { id: listing.userPokemonId } });
			if (!pokemon || pokemon.userId !== listing.sellerId || pokemon.inParty) {
				throw new MarketEntryUnavailableError('O Pokémon anunciado não está mais disponível');
			}
			if (await this.ownsSpecies(transaction, buyerId, pokemon.pokemonId)) {
				throw new SpeciesAlreadyOwnedError();
			}
			if ((lockedUsers.get(buyerId) ?? 0) < listing.price) {
				throw new InsufficientCoinsError();
			}

			const buyer = await transaction.user.update({
				where: { id: buyerId },
				data: { coins: { decrement: listing.price } },
				select: { coins: true },
			});
			await transaction.user.update({
				where: { id: listing.sellerId },
				data: { coins: { increment: listing.price } },
			});
			const boughtPokemon = await this.transferPokemon(transaction, pokemon, buyerId);
			const soldListing = await transaction.saleListing.update({
				where: { id: listingId },
				data: { status: SaleListingStatus.SOLD, buyerId, soldAt: new Date() },
				include: saleListingInclude,
			});
			return { coins: buyer.coins, listing: soldListing, pokemon: boughtPokemon };
		});
	}

	cancelSaleListing(listingId: string, userId: string): Promise<SaleListingWithDetails> {
		return this.prisma.$transaction(async (transaction) => {
			const lockedListings = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM sale_listings WHERE id = ${listingId} FOR UPDATE
			`;
			const listing = lockedListings.length === 0
				? null
				: await transaction.saleListing.findUniqueOrThrow({ where: { id: listingId } });
			if (!listing || listing.sellerId !== userId) {
				throw new SaleListingNotFoundError();
			}
			if (listing.status !== SaleListingStatus.OPEN) {
				throw new MarketEntryUnavailableError('Este anúncio de venda não está mais aberto');
			}
			return transaction.saleListing.update({
				where: { id: listingId },
				data: { status: SaleListingStatus.CANCELLED },
				include: saleListingInclude,
			});
		});
	}

	findOpenTradeOffers(excludingUserId: string, limit: number): Promise<TradeOfferWithDetails[]> {
		return this.prisma.tradeOffer.findMany({
			where: { status: TradeOfferStatus.OPEN, ownerId: { not: excludingUserId } },
			include: tradeOfferInclude,
			orderBy: { createdAt: 'desc' },
			take: limit,
		});
	}

	findUserTradeOffers(userId: string, limit: number): Promise<TradeOfferWithDetails[]> {
		return this.prisma.tradeOffer.findMany({
			where: { OR: [{ ownerId: userId }, { acceptedById: userId }] },
			include: tradeOfferInclude,
			orderBy: { createdAt: 'desc' },
			take: limit,
		});
	}

	createTradeOffer(
		userId: string,
		userPokemonId: string,
		requestedPokemonId: number,
	): Promise<TradeOfferWithDetails> {
		return this.prisma.$transaction(async (transaction) => {
			await this.lockUser(transaction, userId);
			const offered = await this.requireTradablePokemon(transaction, userId, userPokemonId);
			if (await this.ownsSpecies(transaction, userId, requestedPokemonId)) {
				throw new SpeciesAlreadyOwnedError();
			}
			if (await this.losesLastBasePokemon(transaction, userId, offered.id, offered.pokemonId, requestedPokemonId)) {
				throw new LastBasePokemonError();
			}

			return transaction.tradeOffer.create({
				data: { ownerId: userId, offeredUserPokemonId: userPokemonId, requestedPokemonId },
				include: tradeOfferInclude,
			});
		});
	}

	acceptTradeOffer(
		offerId: string,
		userId: string,
		userPokemonId: string | null,
	): Promise<TradeCompletion> {
		return this.prisma.$transaction(async (transaction) => {
			const lockedOffers = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM trade_offers WHERE id = ${offerId} FOR UPDATE
			`;
			if (lockedOffers.length === 0) {
				throw new TradeOfferNotFoundError();
			}
			const offer = await transaction.tradeOffer.findUniqueOrThrow({ where: { id: offerId } });
			if (offer.status !== TradeOfferStatus.OPEN) {
				throw new MarketEntryUnavailableError('Este anúncio não está mais disponível');
			}
			if (offer.ownerId === userId) {
				throw new OwnMarketEntryError('Você não pode aceitar o próprio anúncio');
			}

			await this.lockUsersInOrder(transaction, [offer.ownerId, userId]);
			const offeredPokemon = await transaction.userPokemon.findUnique({
				where: { id: offer.offeredUserPokemonId },
			});
			if (!offeredPokemon || offeredPokemon.userId !== offer.ownerId || offeredPokemon.inParty) {
				throw new MarketEntryUnavailableError('O Pokémon anunciado não está mais disponível');
			}
			if (await this.ownsSpecies(transaction, offer.ownerId, offer.requestedPokemonId)) {
				throw new MarketEntryUnavailableError('O dono do anúncio já possui a espécie pedida');
			}
			if (await this.ownsSpecies(transaction, userId, offeredPokemon.pokemonId)) {
				throw new SpeciesAlreadyOwnedError();
			}

			const givenPokemon = await transaction.userPokemon.findFirst({
				where: {
					userId,
					pokemonId: offer.requestedPokemonId,
					inParty: false,
					...(userPokemonId === null ? {} : { id: userPokemonId }),
				},
				orderBy: [{ level: 'desc' }, { createdAt: 'asc' }],
			});
			if (!givenPokemon) {
				throw new TradePokemonUnavailableError();
			}
			if (await this.losesLastBasePokemon(
				transaction,
				offer.ownerId,
				offeredPokemon.id,
				offeredPokemon.pokemonId,
				givenPokemon.pokemonId,
			)) {
				throw new MarketEntryUnavailableError('O dono do anúncio ficaria sem Pokémon para a party');
			}
			if (await this.losesLastBasePokemon(
				transaction,
				userId,
				givenPokemon.id,
				givenPokemon.pokemonId,
				offeredPokemon.pokemonId,
			)) {
				throw new LastBasePokemonError();
			}

			const receivedPokemon = await this.transferPokemon(transaction, offeredPokemon, userId);
			await this.transferPokemon(transaction, givenPokemon, offer.ownerId);
			const completedOffer = await transaction.tradeOffer.update({
				where: { id: offerId },
				data: {
					status: TradeOfferStatus.COMPLETED,
					acceptedById: userId,
					receivedUserPokemonId: givenPokemon.id,
					completedAt: new Date(),
				},
				include: tradeOfferInclude,
			});
			return { offer: completedOffer, receivedPokemon };
		});
	}

	cancelTradeOffer(offerId: string, userId: string): Promise<TradeOfferWithDetails> {
		return this.prisma.$transaction(async (transaction) => {
			const lockedOffers = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM trade_offers WHERE id = ${offerId} FOR UPDATE
			`;
			const offer = lockedOffers.length === 0
				? null
				: await transaction.tradeOffer.findUniqueOrThrow({ where: { id: offerId } });
			if (!offer || offer.ownerId !== userId) {
				throw new TradeOfferNotFoundError();
			}
			if (offer.status !== TradeOfferStatus.OPEN) {
				throw new MarketEntryUnavailableError('Este anúncio não está mais aberto');
			}
			return transaction.tradeOffer.update({
				where: { id: offerId },
				data: { status: TradeOfferStatus.CANCELLED },
				include: tradeOfferInclude,
			});
		});
	}

	// A Pokémon can be on the market once: in one open trade offer or one open sale listing.
	private async requireTradablePokemon(
		transaction: Prisma.TransactionClient,
		userId: string,
		userPokemonId: string,
	): Promise<UserPokemon> {
		const pokemon = await transaction.userPokemon.findUnique({ where: { id: userPokemonId } });
		if (!pokemon || pokemon.userId !== userId) {
			throw new MarketPokemonNotOwnedError();
		}
		if (pokemon.inParty) {
			throw new MarketPokemonInPartyError();
		}
		const [openOffer, openListing] = await Promise.all([
			transaction.tradeOffer.findFirst({
				where: { offeredUserPokemonId: userPokemonId, status: TradeOfferStatus.OPEN },
				select: { id: true },
			}),
			transaction.saleListing.findFirst({
				where: { userPokemonId, status: SaleListingStatus.OPEN },
				select: { id: true },
			}),
		]);
		if (openOffer) {
			throw new PokemonAlreadyOfferedError();
		}
		if (openListing) {
			throw new PokemonAlreadyListedError();
		}
		return pokemon;
	}

	// Moves a Pokémon to another trainer's collection and withdraws it from the market.
	private async transferPokemon(
		transaction: Prisma.TransactionClient,
		pokemon: UserPokemon,
		newOwnerId: string,
	): Promise<UserPokemon> {
		await transaction.tradeOffer.updateMany({
			where: { offeredUserPokemonId: pokemon.id, status: TradeOfferStatus.OPEN },
			data: { status: TradeOfferStatus.CANCELLED },
		});
		await transaction.saleListing.updateMany({
			where: { userPokemonId: pokemon.id, status: SaleListingStatus.OPEN },
			data: { status: SaleListingStatus.CANCELLED },
		});
		const transferred = await transaction.userPokemon.update({
			where: { id: pokemon.id },
			data: { userId: newOwnerId, inParty: false, partySlot: null },
		});
		await transaction.pokedexEntry.upsert({
			where: { userId_pokemonId: { userId: newOwnerId, pokemonId: pokemon.pokemonId } },
			create: { userId: newOwnerId, pokemonId: pokemon.pokemonId, seen: true, caught: true },
			update: { seen: true, caught: true },
		});
		return transferred;
	}

	private async lockUser(
		transaction: Prisma.TransactionClient,
		userId: string,
	): Promise<number> {
		const users = await transaction.$queryRaw<Array<{ id: string; coins: number }>>`
			SELECT id, coins FROM users WHERE id = ${userId} FOR UPDATE
		`;
		if (users.length === 0) {
			throw new MarketUserNotFoundError();
		}
		return users[0].coins;
	}

	// Two trainers are always locked in id order so crossed operations cannot deadlock.
	private async lockUsersInOrder(
		transaction: Prisma.TransactionClient,
		userIds: string[],
	): Promise<Map<string, number>> {
		const coins = new Map<string, number>();
		for (const id of [...userIds].sort()) {
			coins.set(id, await this.lockUser(transaction, id));
		}
		return coins;
	}

	private async ownsSpecies(
		transaction: Prisma.TransactionClient,
		userId: string,
		pokemonId: number,
	): Promise<boolean> {
		const owned = await transaction.userPokemon.findFirst({
			where: { userId, pokemonId },
			select: { id: true },
		});
		return owned !== null;
	}

	// The party only takes base Pokémon (not evolutions), so one must stay outside the market.
	private async keepsBasePokemon(
		transaction: Prisma.TransactionClient,
		userId: string,
		excludingUserPokemonId: string,
	): Promise<boolean> {
		const remaining = await transaction.userPokemon.count({
			where: {
				userId,
				id: { not: excludingUserPokemonId },
				pokemon: { evolutionsTo: { none: {} } },
				saleListings: { none: { status: SaleListingStatus.OPEN } },
				offeredInTrades: { none: { status: TradeOfferStatus.OPEN } },
			},
		});
		return remaining > 0;
	}

	// Trading a base Pokémon for an evolution may leave nothing to put in the party.
	private async losesLastBasePokemon(
		transaction: Prisma.TransactionClient,
		userId: string,
		givenUserPokemonId: string,
		givenPokemonId: number,
		receivedPokemonId: number,
	): Promise<boolean> {
		const [givenIsEvolution, receivedIsEvolution] = await Promise.all([
			this.isEvolution(transaction, givenPokemonId),
			this.isEvolution(transaction, receivedPokemonId),
		]);
		if (givenIsEvolution || !receivedIsEvolution) {
			return false;
		}
		return !(await this.keepsBasePokemon(transaction, userId, givenUserPokemonId));
	}

	private async isEvolution(transaction: Prisma.TransactionClient, pokemonId: number): Promise<boolean> {
		const evolvesFrom = await transaction.pokemonEvolution.findFirst({
			where: { toPokemonId: pokemonId },
			select: { fromPokemonId: true },
		});
		return evolvesFrom !== null;
	}
}
