import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
import { PrismaPokemonRepository } from '../src/modules/pokemon/infrastructure/repositories/prisma-pokemon.repository';
import { AddPokemonToPartyUseCase } from '../src/modules/users/application/use-cases/add-pokemon-to-party.use-case';
import { AssignStarterPokemonUseCase } from '../src/modules/users/application/use-cases/assign-starter-pokemon.use-case';
import { CapturePokemonUseCase } from '../src/modules/users/application/use-cases/capture-pokemon.use-case';
import { GetUserPokemonUseCase } from '../src/modules/users/application/use-cases/get-user-pokemon.use-case';
import { UsersRepository } from '../src/modules/users/domain/repositories/users.repository';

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
				orderBy: { id: 'asc' },
			}),
		);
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

	it('requires the starter before capturing any other Pokémon', async () => {
		const addPokemonToCollection = jest.fn();
		const moduleRef = await Test.createTestingModule({
			providers: [
				CapturePokemonUseCase,
				{
					provide: UsersRepository,
					useValue: { findPokemon: jest.fn().mockResolvedValue([]), addPokemonToCollection },
				},
			],
		}).compile();

		await expect(
			moduleRef.get(CapturePokemonUseCase).execute('user-1', 25),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(addPokemonToCollection).not.toHaveBeenCalled();
		await moduleRef.close();
	});

	it('returns all captured Pokémon and the party from the existing Pokémon endpoint', async () => {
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
		const findPokemon = jest.fn().mockResolvedValue([starter]);
		const moduleRef = await Test.createTestingModule({
			providers: [
				GetUserPokemonUseCase,
				{ provide: UsersRepository, useValue: { findPokemon } },
			],
		}).compile();

		await expect(
			moduleRef.get(GetUserPokemonUseCase).execute('user-1'),
		).resolves.toEqual({
			pokemon: [expect.objectContaining(starter)],
			party: [expect.objectContaining(starter)],
		});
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
});
