import { ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AddPokemonToPartyUseCase } from '../src/modules/users/application/use-cases/add-pokemon-to-party.use-case';
import { AssignStarterPokemonUseCase } from '../src/modules/users/application/use-cases/assign-starter-pokemon.use-case';
import { GetUserPartyUseCase } from '../src/modules/users/application/use-cases/get-user-party.use-case';
import { GetUserPokedexUseCase } from '../src/modules/users/application/use-cases/get-user-pokedex.use-case';
import { GetUserPokemonUseCase } from '../src/modules/users/application/use-cases/get-user-pokemon.use-case';
import { GetUserProfileUseCase } from '../src/modules/users/application/use-cases/get-user-profile.use-case';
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
});
