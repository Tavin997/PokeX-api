import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
import { PrismaPokemonRepository } from '../src/modules/pokemon/infrastructure/repositories/prisma-pokemon.repository';
import { AddPokemonToPartyUseCase } from '../src/modules/users/application/use-cases/add-pokemon-to-party.use-case';
import { AssignStarterPokemonUseCase } from '../src/modules/users/application/use-cases/assign-starter-pokemon.use-case';
import { GetUserPartyUseCase } from '../src/modules/users/application/use-cases/get-user-party.use-case';
import { GetUserPokemonUseCase } from '../src/modules/users/application/use-cases/get-user-pokemon.use-case';
import { MovePartyPokemonUseCase } from '../src/modules/users/application/use-cases/move-party-pokemon.use-case';
import { RemovePokemonFromPartyUseCase } from '../src/modules/users/application/use-cases/remove-pokemon-from-party.use-case';
import {
	CampaignInProgressError,
	InvalidPartySlotError,
	PartyFullError,
	PokemonNotInPartyError,
	PokemonNotOwnedError,
	PokemonOnMarketError,
} from '../src/modules/users/domain/errors/user-pokemon.errors';
import { UsersRepository } from '../src/modules/users/domain/repositories/users.repository';
import { PrismaUsersRepository } from '../src/modules/users/infrastructure/repositories/prisma-users.repository';

describe('starter Pokémon and captured Pokémon flows', () => {
	it('queries only the three fixed starter IDs', async () => {
		const findMany = jest.fn().mockResolvedValue([]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaPokemonRepository,
				{ provide: PrismaService, useValue: { pokemon: { findMany } } },
			],
		}).compile();

		await moduleRef.get(PrismaPokemonRepository).findStarters();

		expect(findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { id: { in: [1, 4, 7] } },
				include: {
					evolutionsFrom: {
						include: {
							toPokemon: {
								select: {
									id: true,
									name: true,
									frontSpriteUrl: true,
									backSpriteUrl: true,
									types: true,
									stats: true,
								},
							},
						},
						orderBy: { toPokemonId: 'asc' },
					},
				},
				orderBy: { id: 'asc' },
			}),
		);
		await moduleRef.close();
	});

	it('returns direct evolution species for a Pokémon', async () => {
		const findUnique = jest.fn().mockResolvedValue({
			id: 1,
			name: 'bulbasaur',
			frontSpriteUrl: null,
			backSpriteUrl: null,
			types: ['grass', 'poison'],
			stats: [],
			evolutionsFrom: [{
				toPokemon: {
					id: 2,
					name: 'ivysaur',
					frontSpriteUrl: null,
					backSpriteUrl: null,
					types: ['grass', 'poison'],
					stats: [],
				},
			}],
		});
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaPokemonRepository,
				{ provide: PrismaService, useValue: { pokemon: { findUnique } } },
			],
		}).compile();

		await expect(moduleRef.get(PrismaPokemonRepository).findById(1)).resolves.toMatchObject({
			id: 1,
			evolutions: [{ id: 2, name: 'ivysaur' }],
		});
		await moduleRef.close();
	});

	it('includes direct evolutions in the user collection and party species', async () => {
		const findMany = jest.fn().mockResolvedValue([{
			id: 'user-pokemon-1',
			userId: 'user-1',
			pokemonId: 1,
			inParty: true,
			partySlot: 1,
			experience: 0,
			level: 1,
			currentHp: 10,
			firstEvolutionLevel: 18,
			secondEvolutionLevel: 33,
			moveIds: [33],
			knownMoveIds: [33],
			heldItem: null,
			createdAt: new Date(),
			updatedAt: new Date(),
			pokemon: {
				id: 1,
				name: 'bulbasaur',
				frontSpriteUrl: null,
				backSpriteUrl: null,
				types: ['grass', 'poison'],
				stats: [],
				createdAt: new Date(),
				updatedAt: new Date(),
				evolutionsTo: [],
				evolutionsFrom: [{
					toPokemon: {
						id: 2,
						name: 'ivysaur',
						frontSpriteUrl: null,
						backSpriteUrl: null,
						types: ['grass', 'poison'],
						stats: [],
					},
				}],
			},
		}]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUsersRepository,
				{
					provide: PrismaService,
					useValue: {
						userPokemon: { findMany },
						move: { findMany: jest.fn().mockResolvedValue([{ id: 33, name: 'tackle', type: 'normal', power: 35, accuracy: 95, pp: 35, damageClass: 'physical' }]) },
					},
				},
			],
		}).compile();
		const repository = moduleRef.get(PrismaUsersRepository);

		await expect(repository.findPokemon('user-1')).resolves.toMatchObject([
			{
				pokemon: { isEvolution: false, evolutions: [{ id: 2, name: 'ivysaur' }] },
				moves: [{ id: 33, name: 'tackle' }],
				knownMoves: [{ id: 33, name: 'tackle' }],
				heldItem: null,
			},
		]);
		await expect(repository.findParty('user-1')).resolves.toMatchObject([
			{ pokemon: { evolutions: [{ id: 2, name: 'ivysaur' }] } },
		]);
		// The drawn evolution levels never reach the client.
		const [entry] = await repository.findPokemon('user-1');
		expect(entry).not.toHaveProperty('firstEvolutionLevel');
		expect(entry).not.toHaveProperty('secondEvolutionLevel');
		await moduleRef.close();
	});

	it('pages, sorts and filters the collection in the database', async () => {
		const findMany = jest.fn().mockResolvedValue([]);
		const count = jest.fn().mockResolvedValue(0);
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUsersRepository,
				{ provide: PrismaService, useValue: { userPokemon: { findMany, count } } },
			],
		}).compile();
		const repository = moduleRef.get(PrismaUsersRepository);

		await repository.findPokemonPage('user-1', { page: 3, pageSize: 10, sort: 'RARITY_DESC', type: 'water' });
		const where = { userId: 'user-1', pokemon: { types: { array_contains: ['water'] } } };
		expect(count).toHaveBeenCalledWith({ where });
		expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
			where,
			orderBy: [
				{ pokemon: { rarity: 'desc' } },
				{ pokemonId: 'asc' },
				{ level: 'desc' },
				{ createdAt: 'asc' },
				{ id: 'asc' },
			],
			skip: 20,
			take: 10,
		}));

		await repository.findPokemonPage('user-1', { page: 1, pageSize: 20, sort: 'LEVEL_ASC' });
		expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({
			where: { userId: 'user-1' },
			orderBy: [{ level: 'asc' }, { pokemonId: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
			skip: 0,
			take: 20,
		}));
		await moduleRef.close();
	});

	it('includes direct evolutions in Pokédex species', async () => {
		const findMany = jest.fn().mockResolvedValue([{
			id: 1,
			name: 'bulbasaur',
			frontSpriteUrl: null,
			backSpriteUrl: null,
			types: ['grass', 'poison'],
			stats: [],
			evolutionsFrom: [{
				toPokemon: {
					id: 2,
					name: 'ivysaur',
					frontSpriteUrl: null,
					backSpriteUrl: null,
					types: ['grass', 'poison'],
					stats: [],
				},
			}],
		}]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUsersRepository,
				{
					provide: PrismaService,
					useValue: {
						pokemon: { findMany },
						user: { findUnique: jest.fn().mockResolvedValue({ pokedex: [] }) },
					},
				},
			],
		}).compile();

		await expect(moduleRef.get(PrismaUsersRepository).findPokedex('user-1')).resolves.toMatchObject([
			{ pokemonId: 1, evolutions: [{ id: 2, name: 'ivysaur' }] },
		]);
		await moduleRef.close();
	});

	it('rejects starter selection IDs outside Bulbasaur, Charmander, and Squirtle', async () => {
		const findById = jest.fn();
		const assignStarterPokemon = jest.fn();
		const moduleRef = await Test.createTestingModule({
			providers: [
				AssignStarterPokemonUseCase,
				{ provide: PokemonRepository, useValue: { findById } },
				{ provide: UsersRepository, useValue: { assignStarterPokemon } },
			],
		}).compile();

		await expect(
			moduleRef.get(AssignStarterPokemonUseCase).execute('user-1', 25),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(findById).not.toHaveBeenCalled();
		expect(assignStarterPokemon).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('rejects a second starter when the user already owns a Pokémon', async () => {
		const findById = jest.fn();
		const assignStarterPokemon = jest.fn();
		const moduleRef = await Test.createTestingModule({
			providers: [
				AssignStarterPokemonUseCase,
				{
					provide: UsersRepository,
					useValue: { findPokemon: jest.fn().mockResolvedValue([{ id: 'caught-pokemon' }]), assignStarterPokemon },
				},
				{ provide: PokemonRepository, useValue: { findById } },
			],
		}).compile();

		await expect(
			moduleRef.get(AssignStarterPokemonUseCase).execute('user-1', 4),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(findById).not.toHaveBeenCalled();
		expect(assignStarterPokemon).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('returns a page of the collection with its totals', async () => {
		const starter = {
			id: 'user-pokemon-1',
			userId: 'user-1',
			pokemonId: 1,
			inParty: true,
			partySlot: 1,
			experience: 0,
			level: 1,
			pokemon: { id: 1, name: 'bulbasaur' },
		};
		const findPokemonPage = jest.fn().mockResolvedValue({ total: 41, pokemon: [starter] });
		const moduleRef = await Test.createTestingModule({
			providers: [
				GetUserPokemonUseCase,
				{ provide: UsersRepository, useValue: { findPokemonPage } },
			],
		}).compile();
		const query = { page: 3, pageSize: 20, sort: 'LEVEL_DESC' as const, type: 'grass' };

		await expect(
			moduleRef.get(GetUserPokemonUseCase).execute('user-1', query),
		).resolves.toEqual({
			pokemon: [expect.objectContaining(starter)],
			page: 3,
			pageSize: 20,
			total: 41,
			totalPages: 3,
		});
		expect(findPokemonPage).toHaveBeenCalledWith('user-1', query);
		await moduleRef.close();
	});

	it('returns only party Pokémon from the party endpoint', async () => {
		const starter = {
			id: 'user-pokemon-1',
			userId: 'user-1',
			pokemonId: 1,
			inParty: true,
			partySlot: 1,
			experience: 0,
			level: 1,
			pokemon: { id: 1, name: 'bulbasaur' },
		};
		const findParty = jest.fn().mockResolvedValue([starter]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				GetUserPartyUseCase,
				{ provide: UsersRepository, useValue: { findParty } },
			],
		}).compile();

		await expect(
			moduleRef.get(GetUserPartyUseCase).execute('user-1'),
		).resolves.toEqual({
			party: [expect.objectContaining(starter)],
		});
		expect(findParty).toHaveBeenCalledWith('user-1');
		await moduleRef.close();
	});

	it('does not add an uncaptured Pokémon to the party', async () => {
		const addPokemonToParty = jest.fn();
		const moduleRef = await Test.createTestingModule({
			providers: [
				AddPokemonToPartyUseCase,
				{
					provide: UsersRepository,
					useValue: {
						findPokemon: jest.fn().mockResolvedValue([{ id: 'another-pokemon' }]),
						addPokemonToParty,
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(AddPokemonToPartyUseCase).execute('user-1', 'not-captured'),
		).rejects.toBeInstanceOf(NotFoundException);
		expect(addPokemonToParty).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('lets evolved Pokémon join the party', async () => {
		const update = jest.fn().mockResolvedValue({ id: 'charmeleon', inParty: true, partySlot: 1 });
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: { findUnique: jest.fn().mockResolvedValue(null) },
			tradeOffer: { findFirst: jest.fn().mockResolvedValue(null) },
			saleListing: { findFirst: jest.fn().mockResolvedValue(null) },
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue({
					id: 'charmeleon',
					userId: 'user-1',
					pokemonId: 5,
					inParty: false,
				}),
				findMany: jest.fn().mockResolvedValue([]),
				update,
			},
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUsersRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUsersRepository).addPokemonToParty('user-1', 'charmeleon'),
		).resolves.toMatchObject({ inParty: true, partySlot: 1 });
		expect(update).toHaveBeenCalledWith({
			where: { id: 'charmeleon' },
			data: { inParty: true, partySlot: 1 },
		});
		await moduleRef.close();
	});

	it('locks the user and rechecks the party size before adding a Pokémon', async () => {
		const update = jest.fn();
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: { findUnique: jest.fn().mockResolvedValue(null) },
			tradeOffer: { findFirst: jest.fn().mockResolvedValue(null) },
			saleListing: { findFirst: jest.fn().mockResolvedValue(null) },
			pokemonEvolution: { findFirst: jest.fn().mockResolvedValue(null) },
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue({
					id: 'pokemon-7',
					userId: 'user-1',
					inParty: false,
				}),
				findMany: jest.fn().mockResolvedValue(
					Array.from({ length: 6 }, (_, index) => ({ partySlot: index + 1 })),
				),
				update,
			},
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUsersRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUsersRepository).addPokemonToParty('user-1', 'pokemon-7'),
		).rejects.toBeInstanceOf(PartyFullError);
		expect(transaction.$queryRaw).toHaveBeenCalled();
		expect(update).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it.each([
		['trade offer', { id: 'offer-1' }, null],
		['sale listing', null, { id: 'listing-1' }],
	])('does not add a Pokémon with an open %s to the party', async (_, openOffer, openListing) => {
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([]),
			userMapProgress: { findUnique: jest.fn().mockResolvedValue(null) },
			tradeOffer: { findFirst: jest.fn().mockResolvedValue(openOffer) },
			saleListing: { findFirst: jest.fn().mockResolvedValue(openListing) },
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue({ id: 'pokemon-7', userId: 'user-1', inParty: false }),
				findMany: jest.fn(),
				update: jest.fn(),
			},
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUsersRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUsersRepository).addPokemonToParty('user-1', 'pokemon-7'),
		).rejects.toBeInstanceOf(PokemonOnMarketError);
		expect(transaction.userPokemon.update).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('returns 400 when the party fills up concurrently', async () => {
		const moduleRef = await Test.createTestingModule({
			providers: [
				AddPokemonToPartyUseCase,
				{
					provide: UsersRepository,
					useValue: {
						findPokemon: jest.fn().mockResolvedValue([{ id: 'pokemon-7', inParty: false }]),
						addPokemonToParty: jest.fn().mockRejectedValue(new PartyFullError()),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(AddPokemonToPartyUseCase).execute('user-1', 'pokemon-7'),
		).rejects.toBeInstanceOf(BadRequestException);
		await moduleRef.close();
	});

	it('requires at least one captured Pokémon before managing the party', async () => {
		const addPokemonToParty = jest.fn();
		const moduleRef = await Test.createTestingModule({
			providers: [
				AddPokemonToPartyUseCase,
				{
					provide: UsersRepository,
					useValue: { findPokemon: jest.fn().mockResolvedValue([]), addPokemonToParty },
				},
			],
		}).compile();

		await expect(
			moduleRef.get(AddPokemonToPartyUseCase).execute('user-1', 'pokemon-1'),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(addPokemonToParty).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('removes an owned Pokémon from the party while keeping it in the collection', async () => {
		const removed = {
			id: 'owned-pokemon-1',
			userId: 'user-1',
			pokemonId: 1,
			inParty: false,
			partySlot: null,
			experience: 0,
			level: 1,
			currentHp: 12,
		};
		const removePokemonFromParty = jest.fn().mockResolvedValue(removed);
		const moduleRef = await Test.createTestingModule({
			providers: [
				RemovePokemonFromPartyUseCase,
				{
					provide: UsersRepository,
					useValue: { removePokemonFromParty },
				},
			],
		}).compile();

		await expect(
			moduleRef.get(RemovePokemonFromPartyUseCase).execute('user-1', removed.id),
		).resolves.toMatchObject({ inParty: false, partySlot: null });
		expect(removePokemonFromParty).toHaveBeenCalledWith('user-1', removed.id);
		await moduleRef.close();
	});

	it.each([
		['adds', 'addPokemonToParty'],
		['removes', 'removePokemonFromParty'],
	] as const)('never %s party Pokémon while a campaign is active', async (_, method) => {
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'user-1' }]),
			userMapProgress: {
				findUnique: jest.fn().mockResolvedValue({
					expiresAt: new Date(Date.now() + 60_000),
				}),
			},
			userPokemon: { findUnique: jest.fn(), update: jest.fn() },
		};
		const moduleRef = await Test.createTestingModule({
			providers: [
				PrismaUsersRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) =>
							callback(transaction),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(PrismaUsersRepository)[method]('user-1', 'owned-pokemon-1'),
		).rejects.toBeInstanceOf(CampaignInProgressError);
		expect(transaction.userPokemon.findUnique).not.toHaveBeenCalled();
		expect(transaction.userPokemon.update).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('returns 400 when the party is changed during a campaign', async () => {
		const moduleRef = await Test.createTestingModule({
			providers: [
				RemovePokemonFromPartyUseCase,
				{
					provide: UsersRepository,
					useValue: {
						removePokemonFromParty: jest.fn().mockRejectedValue(new CampaignInProgressError()),
					},
				},
			],
		}).compile();

		await expect(
			moduleRef.get(RemovePokemonFromPartyUseCase).execute('user-1', 'owned-pokemon-1'),
		).rejects.toBeInstanceOf(BadRequestException);
		await moduleRef.close();
	});

	function createMoveRepository(party: Array<{ id: string; partySlot: number }>, moved: Record<string, unknown>) {
		const transaction = {
			$queryRaw: jest.fn().mockResolvedValue([{ id: 'user-1' }]),
			userPokemon: {
				findUnique: jest.fn().mockResolvedValue(moved),
				findMany: jest.fn().mockResolvedValue(party),
				update: jest.fn().mockResolvedValue({}),
			},
		};
		return Test.createTestingModule({
			providers: [
				PrismaUsersRepository,
				{
					provide: PrismaService,
					useValue: {
						$transaction: (callback: (tx: typeof transaction) => unknown) => callback(transaction),
					},
				},
			],
		}).compile().then((moduleRef) => ({ repository: moduleRef.get(PrismaUsersRepository), transaction, moduleRef }));
	}

	it('swaps two party members, freeing the moved slot first to keep slots unique', async () => {
		const party = [
			{ id: 'pokemon-a', partySlot: 1 },
			{ id: 'pokemon-b', partySlot: 2 },
			{ id: 'pokemon-c', partySlot: 3 },
		];
		const { repository, transaction, moduleRef } = await createMoveRepository(
			party,
			{ id: 'pokemon-c', userId: 'user-1', inParty: true, partySlot: 3 },
		);

		await repository.movePartyPokemon('user-1', 'pokemon-c', 1);

		expect(transaction.userPokemon.update.mock.calls.map(([args]) => args)).toEqual([
			{ where: { id: 'pokemon-c' }, data: { partySlot: null } },
			{ where: { id: 'pokemon-a' }, data: { partySlot: 3 } },
			{ where: { id: 'pokemon-c' }, data: { partySlot: 1 } },
		]);
		await moduleRef.close();
	});

	it('rejects a slot beyond the party size and Pokémon outside the party', async () => {
		const party = [{ id: 'pokemon-a', partySlot: 1 }, { id: 'pokemon-b', partySlot: 2 }];
		const outOfRange = await createMoveRepository(party, { id: 'pokemon-a', userId: 'user-1', inParty: true, partySlot: 1 });
		await expect(outOfRange.repository.movePartyPokemon('user-1', 'pokemon-a', 3))
			.rejects.toBeInstanceOf(InvalidPartySlotError);
		expect(outOfRange.transaction.userPokemon.update).not.toHaveBeenCalled();
		await outOfRange.moduleRef.close();

		const benched = await createMoveRepository(party, { id: 'pokemon-z', userId: 'user-1', inParty: false, partySlot: null });
		await expect(benched.repository.movePartyPokemon('user-1', 'pokemon-z', 1))
			.rejects.toBeInstanceOf(PokemonNotInPartyError);
		await benched.moduleRef.close();
	});

	it('returns the reordered party and maps move errors to HTTP', async () => {
		const movePartyPokemon = jest.fn()
			.mockResolvedValueOnce(undefined)
			.mockRejectedValueOnce(new InvalidPartySlotError())
			.mockRejectedValueOnce(new PokemonNotOwnedError());
		const findParty = jest.fn().mockResolvedValue([{ id: 'pokemon-b', partySlot: 1 }, { id: 'pokemon-a', partySlot: 2 }]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				MovePartyPokemonUseCase,
				{ provide: UsersRepository, useValue: { movePartyPokemon, findParty } },
			],
		}).compile();
		const useCase = moduleRef.get(MovePartyPokemonUseCase);

		await expect(useCase.execute('user-1', 'pokemon-a', 2)).resolves.toMatchObject({
			party: [{ id: 'pokemon-b', partySlot: 1 }, { id: 'pokemon-a', partySlot: 2 }],
		});
		await expect(useCase.execute('user-1', 'pokemon-a', 6)).rejects.toBeInstanceOf(BadRequestException);
		await expect(useCase.execute('user-1', 'pokemon-x', 1)).rejects.toBeInstanceOf(NotFoundException);
		await moduleRef.close();
	});
});

