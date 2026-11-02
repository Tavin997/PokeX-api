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
import { GetMarketShopUseCase } from '../src/modules/market/application/use-cases/get-market-shop.use-case';
import { ListTradeOffersUseCase } from '../src/modules/market/application/use-cases/list-trade-offers.use-case';
import { PurchaseMarketPokemonUseCase } from '../src/modules/market/application/use-cases/purchase-market-pokemon.use-case';
import {
	InsufficientCoinsError,
	PokemonAlreadyOfferedError,
	SpeciesAlreadyOwnedError,
	TradeOfferUnavailableError,
} from '../src/modules/market/domain/errors/market.errors';
import { MarketRepository } from '../src/modules/market/domain/repositories/market.repository';
import { PrismaMarketRepository } from '../src/modules/market/infrastructure/repositories/prisma-market.repository';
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

describe('market shop', () => {
	it('prices each species from its base experience and flags owned species', async () => {
		const { useCase, close } = await createUseCase(GetMarketShopUseCase, {
			findCoins: jest.fn().mockResolvedValue(300),
			findShopPokemon: jest.fn().mockResolvedValue([pikachu, { ...pikachu, id: 1, name: 'bulbasaur', baseExperience: 64 }]),
			findCollection: jest.fn().mockResolvedValue([{ id: 'owned-1', pokemonId: 1, inParty: true }]),
		});

		await expect(useCase.execute('ash')).resolves.toEqual({
			coins: 300,
			items: [
				expect.objectContaining({ type: 'POKEMON', pokemonId: 25, price: 224, level: 5, owned: false }),
				expect.objectContaining({ type: 'POKEMON', pokemonId: 1, price: 128, level: 5, owned: true }),
			],
		});
		await close();
	});

	it('buys a Pokémon at level 5 for its price and reports missing coins as 400', async () => {
		const purchasePokemon = jest.fn()
			.mockResolvedValueOnce({ coins: 76, pokemon: { id: 'new-pikachu', level: 5 } })
			.mockRejectedValueOnce(new InsufficientCoinsError())
			.mockRejectedValueOnce(new SpeciesAlreadyOwnedError());
		const { useCase, close } = await createUseCase(PurchaseMarketPokemonUseCase, {
			findShopPokemonById: jest.fn().mockResolvedValue(pikachu),
			purchasePokemon,
		});

		await expect(useCase.execute('ash', 25)).resolves.toEqual({ coins: 76, pokemon: { id: 'new-pikachu', level: 5 } });
		expect(purchasePokemon).toHaveBeenCalledWith('ash', 25, 224, 5);
		await expect(useCase.execute('ash', 25)).rejects.toBeInstanceOf(BadRequestException);
		await expect(useCase.execute('ash', 25)).rejects.toThrow('Você já possui um Pokémon dessa espécie');
		await close();
	});

	it('locks the buyer and refuses the purchase without enough coins', async () => {
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'ash', coins: 100 }]),
			userPokemon: { findFirst: jest.fn(), create: jest.fn() },
			user: { update: jest.fn() },
		};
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

		await expect(
			moduleRef.get(PrismaMarketRepository).purchasePokemon('ash', 25, 224, 5),
		).rejects.toBeInstanceOf(InsufficientCoinsError);
		expect(transaction.user.update).not.toHaveBeenCalled();
		expect(transaction.userPokemon.create).not.toHaveBeenCalled();
		await moduleRef.close();
	});
});

describe('trade market', () => {
	it('lists open offers and tells whether the trainer can accept each one', async () => {
		const { useCase, close } = await createUseCase(ListTradeOffersUseCase, {
			findOpenTradeOffers: jest.fn().mockResolvedValue([
				createOffer(),
				createOffer({ id: 'offer-2', requestedPokemonId: 4 }),
			]),
			findCollection: jest.fn().mockResolvedValue([{ id: 'ash-pikachu', pokemonId: 25, inParty: false }]),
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

	it('does not count a party member as available to trade', async () => {
		const { useCase, close } = await createUseCase(ListTradeOffersUseCase, {
			findOpenTradeOffers: jest.fn().mockResolvedValue([createOffer()]),
			findCollection: jest.fn().mockResolvedValue([{ id: 'ash-pikachu', pokemonId: 25, inParty: true }]),
		});

		await expect(useCase.execute('ash')).resolves.toMatchObject({ offers: [{ canAccept: false }] });
		await close();
	});

	it('validates the requested species and maps offer rule violations', async () => {
		const createTradeOffer = jest.fn().mockRejectedValue(new PokemonAlreadyOfferedError());
		const { useCase, close } = await createUseCase(CreateTradeOfferUseCase, {
			findShopPokemonById: jest.fn().mockResolvedValueOnce(null).mockResolvedValue(pikachu),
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
			.mockRejectedValueOnce(new TradeOfferUnavailableError('Este anúncio não está mais disponível'));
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
	it('validates the purchase body and the trade offer body', async () => {
		const purchase = jest.fn().mockResolvedValue({ coins: 0, pokemon: {} });
		const moduleRef = await Test.createTestingModule({
			controllers: [MarketController],
			providers: [
				{ provide: GetMarketShopUseCase, useValue: { execute: jest.fn() } },
				{ provide: PurchaseMarketPokemonUseCase, useValue: { execute: purchase } },
				{ provide: ListTradeOffersUseCase, useValue: { execute: jest.fn(), listMine: jest.fn() } },
				{ provide: CreateTradeOfferUseCase, useValue: { execute: jest.fn() } },
				{ provide: AcceptTradeOfferUseCase, useValue: { execute: jest.fn() } },
				{ provide: CancelTradeOfferUseCase, useValue: { execute: jest.fn() } },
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
			const invalid = await app.inject({
				method: 'POST',
				url: '/api/market/shop/purchases',
				payload: { type: 'ITEM', pokemonId: 25 },
			});
			expect(invalid.statusCode).toBe(400);
			expect(purchase).not.toHaveBeenCalled();

			const valid = await app.inject({
				method: 'POST',
				url: '/api/market/shop/purchases',
				payload: { type: 'POKEMON', pokemonId: '25' },
			});
			expect(valid.statusCode).toBe(201);
			expect(purchase).toHaveBeenCalledWith('ash', 25);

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
