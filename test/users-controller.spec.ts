import { ExecutionContext, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AddPokemonToPartyUseCase } from '../src/modules/users/application/use-cases/add-pokemon-to-party.use-case';
import { AssignStarterPokemonUseCase } from '../src/modules/users/application/use-cases/assign-starter-pokemon.use-case';
import { GetUserPartyUseCase } from '../src/modules/users/application/use-cases/get-user-party.use-case';
import { GetUserPokedexUseCase } from '../src/modules/users/application/use-cases/get-user-pokedex.use-case';
import { GetUserPokemonUseCase } from '../src/modules/users/application/use-cases/get-user-pokemon.use-case';
import { GetUserProfileUseCase } from '../src/modules/users/application/use-cases/get-user-profile.use-case';
import { MovePartyPokemonUseCase } from '../src/modules/users/application/use-cases/move-party-pokemon.use-case';
import { SetPokemonMovesUseCase } from '../src/modules/users/application/use-cases/set-pokemon-moves.use-case';
import { RemovePokemonFromPartyUseCase } from '../src/modules/users/application/use-cases/remove-pokemon-from-party.use-case';
import { JwtAuthGuard } from '../src/shared/guards/jwt-auth.guard';
import { UsersController } from '../src/modules/users/presentation/controllers/users.controller';

describe('UsersController party routes', () => {
	it('removes a Pokémon from the authenticated user party', async () => {
		const removedPokemon = {
			id: 'owned-pokemon-1',
			userId: 'user-1',
			pokemonId: 1,
			inParty: false,
			partySlot: null,
			experience: 0,
			level: 1,
			currentHp: 12,
		};
		const execute = jest.fn().mockResolvedValue(removedPokemon);
		const moduleRef = await Test.createTestingModule({
			controllers: [UsersController],
			providers: [
				{ provide: AssignStarterPokemonUseCase, useValue: {} },
				{ provide: GetUserPokemonUseCase, useValue: {} },
				{ provide: GetUserPartyUseCase, useValue: {} },
				{ provide: GetUserProfileUseCase, useValue: {} },
				{ provide: GetUserPokedexUseCase, useValue: {} },
				{ provide: AddPokemonToPartyUseCase, useValue: {} },
				{ provide: RemovePokemonFromPartyUseCase, useValue: { execute } },
				{ provide: MovePartyPokemonUseCase, useValue: {} },
				{ provide: SetPokemonMovesUseCase, useValue: {} },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: ExecutionContext) => {
					context.switchToHttp().getRequest().user = { sub: 'user-1' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		await app.init();

		try {
			const response = await app.inject({
				method: 'DELETE',
				url: '/users/me/party/owned-pokemon-1',
			});

			expect(response.statusCode).toBe(200);
			expect(response.json()).toMatchObject({
				id: 'owned-pokemon-1',
				inParty: false,
				partySlot: null,
			});
			expect(execute).toHaveBeenCalledWith('user-1', 'owned-pokemon-1');

			const directCaptureResponse = await app.inject({
				method: 'POST',
				url: '/users/me/capture/25',
			});
			expect(directCaptureResponse.statusCode).toBe(404);
		} finally {
			await app.close();
		}
	});

	it('moves a party member to another slot and validates the slot', async () => {
		const party = { party: [{ id: 'owned-pokemon-2', partySlot: 1 }, { id: 'owned-pokemon-1', partySlot: 2 }] };
		const execute = jest.fn().mockResolvedValue(party);
		const moduleRef = await Test.createTestingModule({
			controllers: [UsersController],
			providers: [
				{ provide: AssignStarterPokemonUseCase, useValue: {} },
				{ provide: GetUserPokemonUseCase, useValue: {} },
				{ provide: GetUserPartyUseCase, useValue: {} },
				{ provide: GetUserProfileUseCase, useValue: {} },
				{ provide: GetUserPokedexUseCase, useValue: {} },
				{ provide: AddPokemonToPartyUseCase, useValue: {} },
				{ provide: RemovePokemonFromPartyUseCase, useValue: {} },
				{ provide: MovePartyPokemonUseCase, useValue: { execute } },
				{ provide: SetPokemonMovesUseCase, useValue: {} },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: ExecutionContext) => {
					context.switchToHttp().getRequest().user = { sub: 'user-1' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
		await app.init();

		try {
			for (const slot of [0, 7, 'first']) {
				const invalid = await app.inject({
					method: 'PATCH',
					url: '/users/me/party/owned-pokemon-1/slot',
					payload: { slot },
				});
				expect(invalid.statusCode).toBe(400);
			}
			expect(execute).not.toHaveBeenCalled();

			const response = await app.inject({
				method: 'PATCH',
				url: '/users/me/party/owned-pokemon-1/slot',
				payload: { slot: 2 },
			});
			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual(party);
			expect(execute).toHaveBeenCalledWith('user-1', 'owned-pokemon-1', 2);
		} finally {
			await app.close();
		}
	});

	it('reads the collection query with defaults and rejects invalid filters', async () => {
		const page = { pokemon: [], page: 1, pageSize: 20, total: 0, totalPages: 0 };
		const execute = jest.fn().mockResolvedValue(page);
		const moduleRef = await Test.createTestingModule({
			controllers: [UsersController],
			providers: [
				{ provide: AssignStarterPokemonUseCase, useValue: {} },
				{ provide: GetUserPokemonUseCase, useValue: { execute } },
				{ provide: GetUserPartyUseCase, useValue: {} },
				{ provide: GetUserProfileUseCase, useValue: {} },
				{ provide: GetUserPokedexUseCase, useValue: {} },
				{ provide: AddPokemonToPartyUseCase, useValue: {} },
				{ provide: RemovePokemonFromPartyUseCase, useValue: {} },
				{ provide: MovePartyPokemonUseCase, useValue: {} },
				{ provide: SetPokemonMovesUseCase, useValue: {} },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: ExecutionContext) => {
					context.switchToHttp().getRequest().user = { sub: 'user-1' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
		await app.init();

		try {
			const defaults = await app.inject({ method: 'GET', url: '/users/me/pokemon' });
			expect(defaults.statusCode).toBe(200);
			expect(defaults.json()).toEqual(page);
			expect(execute).toHaveBeenLastCalledWith('user-1', { page: 1, pageSize: 20, sort: 'POKEDEX_ASC' });

			await app.inject({ method: 'GET', url: '/users/me/pokemon?page=2&pageSize=50&sort=rarity_desc&type=Fire' });
			expect(execute).toHaveBeenLastCalledWith('user-1', { page: 2, pageSize: 50, sort: 'RARITY_DESC', type: 'fire' });

			for (const query of ['page=0', 'pageSize=101', 'sort=NAME_ASC', 'type=shadow', 'page=first']) {
				const invalid = await app.inject({ method: 'GET', url: `/users/me/pokemon?${query}` });
				expect(invalid.statusCode).toBe(400);
			}
			expect(execute).toHaveBeenCalledTimes(2);
		} finally {
			await app.close();
		}
	});
});
