import { Injectable } from '@nestjs/common';
import { Prisma, TradeOfferStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { calculateMaxHp } from '../../../users/domain/entities/pokemon-health';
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
} from '../../domain/errors/market.errors';
import {
	CollectionEntry,
	MarketRepository,
	PokemonPurchase,
	ShopPokemon,
	TradeCompletion,
	tradeOfferInclude,
	TradeOfferWithDetails,
} from '../../domain/repositories/market.repository';

const shopPokemonSelect = {
	id: true,
	name: true,
	frontSpriteUrl: true,
	backSpriteUrl: true,
	types: true,
	baseExperience: true,
} as const;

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

	findShopPokemon(): Promise<ShopPokemon[]> {
		return this.prisma.pokemon.findMany({ select: shopPokemonSelect, orderBy: { id: 'asc' } });
	}

	findShopPokemonById(pokemonId: number): Promise<ShopPokemon | null> {
		return this.prisma.pokemon.findUnique({ where: { id: pokemonId }, select: shopPokemonSelect });
	}

	findCollection(userId: string): Promise<CollectionEntry[]> {
		return this.prisma.userPokemon.findMany({
			where: { userId },
			select: { id: true, pokemonId: true, inParty: true },
		});
	}

	purchasePokemon(
		userId: string,
		pokemonId: number,
		price: number,
		level: number,
	): Promise<PokemonPurchase> {
		return this.prisma.$transaction(async (transaction) => {
			const user = await this.lockUser(transaction, userId);
			if (user.coins < price) {
				throw new InsufficientCoinsError();
			}
			if (await this.ownsSpecies(transaction, userId, pokemonId)) {
				throw new SpeciesAlreadyOwnedError();
			}

			const species = await transaction.pokemon.findUniqueOrThrow({
				where: { id: pokemonId },
				select: { stats: true },
			});
			const updatedUser = await transaction.user.update({
				where: { id: userId },
				data: { coins: { decrement: price } },
				select: { coins: true },
			});
			const pokemon = await transaction.userPokemon.create({
				data: {
					userId,
					pokemonId,
					inParty: false,
					experience: level === 1 ? 0 : level ** 3,
					level,
					currentHp: calculateMaxHp(species.stats, level),
				},
			});
			await this.markCaught(transaction, userId, pokemonId);
			return { coins: updatedUser.coins, pokemon };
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
			const pokemon = await transaction.userPokemon.findUnique({ where: { id: userPokemonId } });
			if (!pokemon || pokemon.userId !== userId) {
				throw new MarketPokemonNotOwnedError();
			}
			if (pokemon.inParty) {
				throw new MarketPokemonInPartyError();
			}
			const existingOffer = await transaction.tradeOffer.findFirst({
				where: { offeredUserPokemonId: userPokemonId, status: TradeOfferStatus.OPEN },
				select: { id: true },
			});
			if (existingOffer) {
				throw new PokemonAlreadyOfferedError();
			}
			if (await this.ownsSpecies(transaction, userId, requestedPokemonId)) {
				throw new SpeciesAlreadyOwnedError();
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
				throw new TradeOfferUnavailableError('Este anúncio não está mais disponível');
			}
			if (offer.ownerId === userId) {
				throw new OwnTradeOfferError();
			}

			// Both trainers are locked in a fixed order so two crossed trades cannot deadlock.
			for (const id of [offer.ownerId, userId].sort()) {
				await this.lockUser(transaction, id);
			}

			const offeredPokemon = await transaction.userPokemon.findUnique({
				where: { id: offer.offeredUserPokemonId },
			});
			if (!offeredPokemon || offeredPokemon.userId !== offer.ownerId || offeredPokemon.inParty) {
				throw new TradeOfferUnavailableError('O Pokémon anunciado não está mais disponível');
			}
			if (await this.ownsSpecies(transaction, offer.ownerId, offer.requestedPokemonId)) {
				throw new TradeOfferUnavailableError('O dono do anúncio já possui a espécie pedida');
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

			// A Pokémon leaving its trainer cannot stay announced in another offer.
			await transaction.tradeOffer.updateMany({
				where: {
					offeredUserPokemonId: givenPokemon.id,
					status: TradeOfferStatus.OPEN,
				},
				data: { status: TradeOfferStatus.CANCELLED },
			});
			const receivedPokemon = await transaction.userPokemon.update({
				where: { id: offeredPokemon.id },
				data: { userId, inParty: false, partySlot: null },
			});
			await transaction.userPokemon.update({
				where: { id: givenPokemon.id },
				data: { userId: offer.ownerId, inParty: false, partySlot: null },
			});
			await this.markCaught(transaction, userId, offeredPokemon.pokemonId);
			await this.markCaught(transaction, offer.ownerId, givenPokemon.pokemonId);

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
			if (lockedOffers.length === 0) {
				throw new TradeOfferNotFoundError();
			}
			const offer = await transaction.tradeOffer.findUniqueOrThrow({ where: { id: offerId } });
			if (offer.ownerId !== userId) {
				throw new TradeOfferNotFoundError();
			}
			if (offer.status !== TradeOfferStatus.OPEN) {
				throw new TradeOfferUnavailableError('Este anúncio não está mais aberto');
			}
			return transaction.tradeOffer.update({
				where: { id: offerId },
				data: { status: TradeOfferStatus.CANCELLED },
				include: tradeOfferInclude,
			});
		});
	}

	private async lockUser(
		transaction: Prisma.TransactionClient,
		userId: string,
	): Promise<{ id: string; coins: number }> {
		const users = await transaction.$queryRaw<Array<{ id: string; coins: number }>>`
			SELECT id, coins FROM users WHERE id = ${userId} FOR UPDATE
		`;
		if (users.length === 0) {
			throw new MarketUserNotFoundError();
		}
		return users[0];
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

	private async markCaught(
		transaction: Prisma.TransactionClient,
		userId: string,
		pokemonId: number,
	): Promise<void> {
		await transaction.pokedexEntry.upsert({
			where: { userId_pokemonId: { userId, pokemonId } },
			create: { userId, pokemonId, seen: true, caught: true },
			update: { seen: true, caught: true },
		});
	}
}
