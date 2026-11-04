import {
	BadRequestException,
	ConflictException,
	NotFoundException,
	ValidationPipe,
} from '@nestjs/common';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { AcceptTradeOfferUseCase } from '../src/modules/market/application/use-cases/accept-trade-offer.use-case';
import { CancelTradeOfferUseCase } from '../src/modules/market/application/use-cases/cancel-trade-offer.use-case';
import { CreateTradeOfferUseCase } from '../src/modules/market/application/use-cases/create-trade-offer.use-case';
import { BuySaleListingUseCase } from '../src/modules/market/application/use-cases/buy-sale-listing.use-case';
import { CancelSaleListingUseCase } from '../src/modules/market/application/use-cases/cancel-sale-listing.use-case';
import { CreateSaleListingUseCase } from '../src/modules/market/application/use-cases/create-sale-listing.use-case';
import { ListSaleListingsUseCase } from '../src/modules/market/application/use-cases/list-sale-listings.use-case';
import { ListTradeOffersUseCase } from '../src/modules/market/application/use-cases/list-trade-offers.use-case';
import {
	InsufficientCoinsError,
	LastPokemonError,
	MarketEntryUnavailableError,
	PokemonAlreadyOfferedError,
	TradePokemonUnavailableError,
} from '../src/modules/market/domain/errors/market.errors';
import { MarketRepository } from '../src/modules/market/domain/repositories/market.repository';
import { PrismaMarketRepository } from '../src/modules/market/infrastructure/repositories/prisma-market.repository';
import { ListShopItemsUseCase } from '../src/modules/market/application/use-cases/list-shop-items.use-case';
import { BuyShopItemUseCase } from '../src/modules/market/application/use-cases/buy-shop-item.use-case';
import { ListItemListingsUseCase } from '../src/modules/market/application/use-cases/list-item-listings.use-case';
import { CreateItemListingUseCase } from '../src/modules/market/application/use-cases/create-item-listing.use-case';
import { BuyItemListingUseCase } from '../src/modules/market/application/use-cases/buy-item-listing.use-case';
import { CancelItemListingUseCase } from '../src/modules/market/application/use-cases/cancel-item-listing.use-case';
import { MarketController } from '../src/modules/market/presentation/controllers/market.controller';
import { JwtAuthGuard } from '../src/shared/guards/jwt-auth.guard';

const pikachu = {
	id: 25,
	name: 'pikachu',
	frontSpriteUrl: 'front.png',
	backSpriteUrl: 'back.png',
	types: ['electric'],
	baseExperience: 112,
};

function createOffer(overrides: Record<string, unknown> = {}) {
	return {
		id: 'offer-1',
		ownerId: 'misty',
		offeredUserPokemonId: 'misty-staryu',
		requestedPokemonId: 25,
		status: 'OPEN',
		acceptedById: null,
		receivedUserPokemonId: null,
		createdAt: new Date('2026-11-02T10:00:00.000Z'),
		completedAt: null,
		owner: { id: 'misty', username: 'misty' },
		acceptedBy: null,
		offeredPokemon: {
			id: 'misty-staryu',
			userId: 'misty',
			pokemonId: 120,
			level: 8,
			pokemon: { id: 120, name: 'staryu', frontSpriteUrl: null, backSpriteUrl: null, types: ['water'] },
		},
		requestedPokemon: { id: 25, name: 'pikachu', frontSpriteUrl: null, backSpriteUrl: null, types: ['electric'] },
		...overrides,
	};
}

async function createUseCase<T>(useCase: new (...args: never[]) => T, repository: Partial<Record<keyof MarketRepository, jest.Mock>>) {
	const moduleRef = await Test.createTestingModule({
		providers: [useCase, { provide: MarketRepository, useValue: repository }],
	}).compile();
	return { useCase: moduleRef.get(useCase), close: () => moduleRef.close() };
}

function createListing(overrides: Record<string, unknown> = {}) {
	return {
		id: 'listing-1',
		sellerId: 'misty',
		userPokemonId: 'misty-staryu',
		price: 150,
		status: 'OPEN',
		buyerId: null,
		createdAt: new Date('2026-11-02T10:00:00.000Z'),
		soldAt: null,
		seller: { id: 'misty', username: 'misty' },
		buyer: null,
		pokemon: {
			id: 'misty-staryu',
			userId: 'misty',
			pokemonId: 120,
			level: 8,
			pokemon: { id: 120, name: 'staryu', frontSpriteUrl: null, backSpriteUrl: null, types: ['water'] },
		},
		...overrides,
	};
}

async function createRepository(transaction: Record<string, unknown>) {
	const moduleRef = await Test.createTestingModule({
		providers: [
			PrismaMarketRepository,
			{
				provide: PrismaService,
				useValue: {
					$transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
				},
			},
		],
	}).compile();
	return { repository: moduleRef.get(PrismaMarketRepository), close: () => moduleRef.close() };
}

describe('sales market', () => {
	it('lists other trainers Pokémon for sale and whether the user can afford each one', async () => {
		const { useCase, close } = await createUseCase(ListSaleListingsUseCase, {
			findCoins: jest.fn().mockResolvedValue(200),
			findOpenSaleListings: jest.fn().mockResolvedValue([
				createListing(),
				createListing({ id: 'listing-2', price: 500 }),
				createListing({
					id: 'listing-3',
					pokemon: { ...createListing().pokemon, pokemonId: 1, pokemon: { ...createListing().pokemon.pokemon, id: 1 } },
				}),
			]),
		});

		const result = await useCase.execute('ash');

		// Owning the species (listing-3) does not matter: trainers may hold duplicates.
		expect(result.coins).toBe(200);
		expect(result.listings.map(({ id, canBuy }) => ({ id, canBuy }))).toEqual([
			{ id: 'listing-1', canBuy: true },
			{ id: 'listing-2', canBuy: false },
			{ id: 'listing-3', canBuy: true },
		]);
		expect(result.listings[0]).toMatchObject({
			price: 150,
			seller: { id: 'misty', username: 'misty' },
			pokemon: { userPokemonId: 'misty-staryu', pokemonId: 120, name: 'staryu', level: 8 },
		});
		await close();
	});

	it('maps sale rule violations to HTTP errors', async () => {
		const createSaleListing = jest.fn().mockRejectedValue(new LastPokemonError());
		const buySaleListing = jest.fn()
			.mockRejectedValueOnce(new InsufficientCoinsError())
			.mockRejectedValueOnce(new MarketEntryUnavailableError('Este Pokémon não está mais à venda'));
		const repository = { createSaleListing, buySaleListing };
		const create = await createUseCase(CreateSaleListingUseCase, repository);
		const buy = await createUseCase(BuySaleListingUseCase, repository);

		await expect(create.useCase.execute('ash', 'ash-pikachu', 100))
			.rejects.toThrow('Você não pode vender nem trocar o único Pokémon que tem');
		await expect(buy.useCase.execute('ash', 'listing-1')).rejects.toBeInstanceOf(BadRequestException);
		await expect(buy.useCase.execute('ash', 'listing-1')).rejects.toBeInstanceOf(ConflictException);
		await create.close();
		await buy.close();
	});

	it('cancels an open listing of its seller', async () => {
		const cancelSaleListing = jest.fn().mockResolvedValue(createListing({ status: 'CANCELLED' }));
		const { useCase, close } = await createUseCase(CancelSaleListingUseCase, { cancelSaleListing });

		await expect(useCase.execute('misty', 'listing-1')).resolves.toMatchObject({ status: 'CANCELLED' });
		expect(cancelSaleListing).toHaveBeenCalledWith('listing-1', 'misty');
		await close();
	});

	it('does not let a trainer put their last Pokémon up for sale', async () => {
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'ash', coins: 0 }]),
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue({ id: 'ash-pikachu', userId: 'ash', inParty: false }),
				count: jest.fn().mockResolvedValue(0),
			},
			tradeOffer: { findFirst: jest.fn().mockResolvedValue(null) },
			saleListing: {
				findFirst: jest.fn().mockResolvedValue(null),
				count: jest.fn().mockResolvedValue(1),
				create: jest.fn(),
			},
		};
		const { repository, close } = await createRepository(transaction);

		await expect(repository.createSaleListing('ash', 'ash-pikachu', 100))
			.rejects.toBeInstanceOf(LastPokemonError);
		// Any other Pokémon counts, even one that is also on the market.
		expect(transaction.userPokemon.count).toHaveBeenCalledWith({
			where: { userId: 'ash', id: { not: 'ash-pikachu' } },
		});
		expect(transaction.saleListing.create).not.toHaveBeenCalled();
		await close();
	});

	it('refuses a purchase that would take the seller\'s only Pokémon', async () => {
		const transaction = {
			$queryRaw: jest.fn()
				.mockResolvedValueOnce([{ id: 'listing-1' }])
				.mockResolvedValueOnce([{ id: 'ash', coins: 500 }])
				.mockResolvedValueOnce([{ id: 'misty', coins: 10 }]),
			saleListing: {
				findUniqueOrThrow: jest.fn().mockResolvedValue({
					id: 'listing-1',
					sellerId: 'misty',
					userPokemonId: 'misty-staryu',
					price: 150,
					status: 'OPEN',
				}),
				update: jest.fn(),
			},
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue({ id: 'misty-staryu', userId: 'misty', pokemonId: 120, inParty: false }),
				count: jest.fn().mockResolvedValue(0),
				update: jest.fn(),
			},
			user: { update: jest.fn() },
		};
		const { repository, close } = await createRepository(transaction);

		await expect(repository.buySaleListing('listing-1', 'ash')).rejects.toBeInstanceOf(MarketEntryUnavailableError);
		expect(transaction.user.update).not.toHaveBeenCalled();
		expect(transaction.userPokemon.update).not.toHaveBeenCalled();
		await close();
	});

	it('moves the coins to the seller and the Pokémon to the buyer', async () => {
		const pokemon = { id: 'misty-staryu', userId: 'misty', pokemonId: 120, inParty: false };
		const transaction = {
			$queryRaw: jest.fn()
				.mockResolvedValueOnce([{ id: 'listing-1' }])
				.mockResolvedValueOnce([{ id: 'ash', coins: 200 }])
				.mockResolvedValueOnce([{ id: 'misty', coins: 10 }]),
			saleListing: {
				findUniqueOrThrow: jest.fn().mockResolvedValue({
					id: 'listing-1',
					sellerId: 'misty',
					userPokemonId: 'misty-staryu',
					price: 150,
					status: 'OPEN',
				}),
				updateMany: jest.fn(),
				update: jest.fn().mockResolvedValue(createListing({ status: 'SOLD', buyerId: 'ash' })),
			},
			tradeOffer: { updateMany: jest.fn() },
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue(pokemon),
				findFirst: jest.fn().mockResolvedValue(null),
				count: jest.fn().mockResolvedValue(2),
				update: jest.fn().mockResolvedValue({ ...pokemon, userId: 'ash' }),
			},
			user: { update: jest.fn().mockResolvedValue({ coins: 50 }) },
			pokedexEntry: { upsert: jest.fn() },
		};
		const { repository, close } = await createRepository(transaction);

		const purchase = await repository.buySaleListing('listing-1', 'ash');

		expect(purchase.coins).toBe(50);
		expect(purchase.pokemon.userId).toBe('ash');
		expect(transaction.user.update).toHaveBeenCalledWith({
			where: { id: 'ash' },
			data: { coins: { decrement: 150 } },
			select: { coins: true },
		});
		expect(transaction.user.update).toHaveBeenCalledWith({
			where: { id: 'misty' },
			data: { coins: { increment: 150 } },
		});
		expect(transaction.userPokemon.update).toHaveBeenCalledWith({
			where: { id: 'misty-staryu' },
			data: { userId: 'ash', inParty: false, partySlot: null },
		});
		expect(transaction.saleListing.update).toHaveBeenCalledWith(expect.objectContaining({
			data: expect.objectContaining({ status: 'SOLD', buyerId: 'ash' }),
		}));
		await close();
	});

	it('refuses the purchase without enough coins and moves nothing', async () => {
		const transaction = {
			$queryRaw: jest.fn()
				.mockResolvedValueOnce([{ id: 'listing-1' }])
				.mockResolvedValueOnce([{ id: 'ash', coins: 100 }])
				.mockResolvedValueOnce([{ id: 'misty', coins: 10 }]),
			saleListing: {
				findUniqueOrThrow: jest.fn().mockResolvedValue({
					id: 'listing-1',
					sellerId: 'misty',
					userPokemonId: 'misty-staryu',
					price: 150,
					status: 'OPEN',
				}),
				update: jest.fn(),
			},
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue({ id: 'misty-staryu', userId: 'misty', pokemonId: 120, inParty: false }),
				findFirst: jest.fn().mockResolvedValue(null),
				count: jest.fn().mockResolvedValue(2),
				update: jest.fn(),
			},
			user: { update: jest.fn() },
		};
		const { repository, close } = await createRepository(transaction);

		await expect(repository.buySaleListing('listing-1', 'ash')).rejects.toBeInstanceOf(InsufficientCoinsError);
		expect(transaction.user.update).not.toHaveBeenCalled();
		expect(transaction.userPokemon.update).not.toHaveBeenCalled();
		await close();
	});
});

describe('trade market', () => {
	it('lists open offers and tells whether the trainer can accept each one', async () => {
		const { useCase, close } = await createUseCase(ListTradeOffersUseCase, {
			findOpenTradeOffers: jest.fn().mockResolvedValue([
				createOffer(),
				createOffer({ id: 'offer-2', requestedPokemonId: 4 }),
			]),
			// Ash already has a Staryu, the offered species, and can still accept.
			findCollection: jest.fn().mockResolvedValue([
				{ id: 'ash-pikachu', pokemonId: 25, inParty: false, onMarket: false },
				{ id: 'ash-staryu', pokemonId: 120, inParty: false, onMarket: false },
			]),
		});

		const { offers } = await useCase.execute('ash');

		expect(offers.map(({ id, canAccept }) => ({ id, canAccept }))).toEqual([
			{ id: 'offer-1', canAccept: true },
			{ id: 'offer-2', canAccept: false },
		]);
		expect(offers[0]).toMatchObject({
			owner: { id: 'misty', username: 'misty' },
			offeredPokemon: { userPokemonId: 'misty-staryu', pokemonId: 120, name: 'staryu', level: 8 },
			requestedPokemon: { pokemonId: 25, name: 'pikachu' },
		});
		await close();
	});

	it('does not count a party member or a Pokémon on the market as available to trade', async () => {
		const { useCase, close } = await createUseCase(ListTradeOffersUseCase, {
			findOpenTradeOffers: jest.fn().mockResolvedValue([createOffer()]),
			findCollection: jest.fn().mockResolvedValue([
				{ id: 'ash-pikachu', pokemonId: 25, inParty: true, onMarket: false },
				{ id: 'ash-pikachu-2', pokemonId: 25, inParty: false, onMarket: true },
			]),
		});

		await expect(useCase.execute('ash')).resolves.toMatchObject({ offers: [{ canAccept: false }] });
		await close();
	});

	it('gives away only a Pokémon of the requested species that is outside the party and the market', async () => {
		const offered = { id: 'misty-staryu', userId: 'misty', pokemonId: 120, inParty: false };
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'offer-1', coins: 0 }]),
			tradeOffer: {
				findUniqueOrThrow: jest.fn().mockResolvedValue({
					id: 'offer-1',
					ownerId: 'misty',
					offeredUserPokemonId: 'misty-staryu',
					requestedPokemonId: 25,
					status: 'OPEN',
				}),
			},
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue(offered),
				findFirst: jest.fn().mockResolvedValue(null),
			},
		};
		const { repository, close } = await createRepository(transaction);

		await expect(repository.acceptTradeOffer('offer-1', 'ash', 'ash-pikachu-2'))
			.rejects.toBeInstanceOf(TradePokemonUnavailableError);
		expect(transaction.userPokemon.findFirst).toHaveBeenCalledWith({
			where: {
				userId: 'ash',
				pokemonId: 25,
				inParty: false,
				saleListings: { none: { status: 'OPEN' } },
				offeredInTrades: { none: { status: 'OPEN' } },
				id: 'ash-pikachu-2',
			},
			orderBy: [{ level: 'desc' }, { createdAt: 'asc' }],
		});
		await close();
	});

	it('does not let either trainer trade away the only Pokémon they own', async () => {
		const offered = { id: 'misty-staryu', userId: 'misty', pokemonId: 120, inParty: false };
		const given = { id: 'ash-pikachu', userId: 'ash', pokemonId: 25, inParty: false };
		const createTransaction = (ownerOthers: number, accepterOthers: number) => ({
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'offer-1', coins: 0 }]),
			tradeOffer: {
				findUniqueOrThrow: jest.fn().mockResolvedValue({
					id: 'offer-1',
					ownerId: 'misty',
					offeredUserPokemonId: 'misty-staryu',
					requestedPokemonId: 25,
					status: 'OPEN',
				}),
				update: jest.fn(),
			},
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue(offered),
				findFirst: jest.fn().mockResolvedValue(given),
				count: jest.fn(({ where }: { where: { userId: string } }) =>
					Promise.resolve(where.userId === 'misty' ? ownerOthers : accepterOthers)),
				update: jest.fn(),
			},
		});

		const ownerAlone = createTransaction(0, 3);
		const owner = await createRepository(ownerAlone);
		await expect(owner.repository.acceptTradeOffer('offer-1', 'ash', null))
			.rejects.toBeInstanceOf(MarketEntryUnavailableError);
		expect(ownerAlone.userPokemon.update).not.toHaveBeenCalled();
		await owner.close();

		const accepterAlone = createTransaction(3, 0);
		const accepter = await createRepository(accepterAlone);
		await expect(accepter.repository.acceptTradeOffer('offer-1', 'ash', null))
			.rejects.toBeInstanceOf(LastPokemonError);
		expect(accepterAlone.userPokemon.update).not.toHaveBeenCalled();
		await accepter.close();
	});

	it('validates the requested species and maps offer rule violations', async () => {
		const createTradeOffer = jest.fn().mockRejectedValue(new PokemonAlreadyOfferedError());
		const { useCase, close } = await createUseCase(CreateTradeOfferUseCase, {
			findSpecies: jest.fn().mockResolvedValueOnce(null).mockResolvedValue(pikachu),
			createTradeOffer,
		});

		await expect(useCase.execute('misty', 'misty-staryu', 999)).rejects.toBeInstanceOf(NotFoundException);
		expect(createTradeOffer).not.toHaveBeenCalled();
		await expect(useCase.execute('misty', 'misty-staryu', 25)).rejects.toBeInstanceOf(BadRequestException);
		await close();
	});

	it('accepts with an automatically chosen Pokémon and reports a taken offer as 409', async () => {
		const acceptTradeOffer = jest.fn()
			.mockResolvedValueOnce({
				offer: createOffer({ status: 'COMPLETED', acceptedBy: { id: 'ash', username: 'ash' } }),
				receivedPokemon: { id: 'misty-staryu', userId: 'ash' },
			})
			.mockRejectedValueOnce(new MarketEntryUnavailableError('Este anúncio não está mais disponível'));
		const { useCase, close } = await createUseCase(AcceptTradeOfferUseCase, { acceptTradeOffer });

		await expect(useCase.execute('ash', 'offer-1', null)).resolves.toMatchObject({
			offer: { status: 'COMPLETED', acceptedBy: { id: 'ash' } },
			receivedPokemon: { id: 'misty-staryu', userId: 'ash' },
		});
		expect(acceptTradeOffer).toHaveBeenCalledWith('offer-1', 'ash', null);
		await expect(useCase.execute('ash', 'offer-1', null)).rejects.toBeInstanceOf(ConflictException);
		await close();
	});

	it('cancels an open offer of its owner', async () => {
		const cancelTradeOffer = jest.fn().mockResolvedValue(createOffer({ status: 'CANCELLED' }));
		const { useCase, close } = await createUseCase(CancelTradeOfferUseCase, { cancelTradeOffer });

		await expect(useCase.execute('misty', 'offer-1')).resolves.toMatchObject({ status: 'CANCELLED' });
		expect(cancelTradeOffer).toHaveBeenCalledWith('offer-1', 'misty');
		await close();
	});
});

describe('market routes', () => {
	it('validates the sale and trade offer bodies', async () => {
		const createSale = jest.fn().mockResolvedValue(createListing());
		const moduleRef = await Test.createTestingModule({
			controllers: [MarketController],
			providers: [
				{ provide: ListSaleListingsUseCase, useValue: { execute: jest.fn(), listMine: jest.fn() } },
				{ provide: CreateSaleListingUseCase, useValue: { execute: createSale } },
				{ provide: BuySaleListingUseCase, useValue: { execute: jest.fn() } },
				{ provide: CancelSaleListingUseCase, useValue: { execute: jest.fn() } },
				{ provide: ListTradeOffersUseCase, useValue: { execute: jest.fn(), listMine: jest.fn() } },
				{ provide: CreateTradeOfferUseCase, useValue: { execute: jest.fn() } },
				{ provide: AcceptTradeOfferUseCase, useValue: { execute: jest.fn() } },
				{ provide: CancelTradeOfferUseCase, useValue: { execute: jest.fn() } },
				{ provide: ListShopItemsUseCase, useValue: { execute: jest.fn() } },
				{ provide: BuyShopItemUseCase, useValue: { execute: jest.fn() } },
				{ provide: ListItemListingsUseCase, useValue: { execute: jest.fn() } },
				{ provide: CreateItemListingUseCase, useValue: { execute: jest.fn() } },
				{ provide: BuyItemListingUseCase, useValue: { execute: jest.fn() } },
				{ provide: CancelItemListingUseCase, useValue: { execute: jest.fn() } },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: { switchToHttp: () => { getRequest: () => { user?: unknown } } }) => {
					context.switchToHttp().getRequest().user = { sub: 'ash' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.setGlobalPrefix('api');
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
		await app.init();

		try {
			for (const price of [0, 100_001, 1.5]) {
				const invalid = await app.inject({
					method: 'POST',
					url: '/api/market/sales',
					payload: { userPokemonId: 'ash-pikachu', price },
				});
				expect(invalid.statusCode).toBe(400);
			}
			expect(createSale).not.toHaveBeenCalled();

			const valid = await app.inject({
				method: 'POST',
				url: '/api/market/sales',
				payload: { userPokemonId: 'ash-pikachu', price: '150' },
			});
			expect(valid.statusCode).toBe(201);
			expect(createSale).toHaveBeenCalledWith('ash', 'ash-pikachu', 150);

			const invalidOffer = await app.inject({
				method: 'POST',
				url: '/api/market/trades',
				payload: { userPokemonId: '', requestedPokemonId: 0 },
			});
			expect(invalidOffer.statusCode).toBe(400);
		} finally {
			await app.close();
		}
	});
});
