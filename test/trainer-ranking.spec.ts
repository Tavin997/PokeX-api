import { NotFoundException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { GetRankedTrainerProfileUseCase } from '../src/modules/users/application/use-cases/get-ranked-trainer-profile.use-case';
import {
	GetTrainerRankingUseCase,
	TRAINER_RANKING_MAX_PAGES,
	TRAINER_RANKING_PAGE_SIZE,
} from '../src/modules/users/application/use-cases/get-trainer-ranking.use-case';
import { UsersRepository } from '../src/modules/users/domain/repositories/users.repository';
import { TrainerRankingController } from '../src/modules/users/presentation/controllers/trainer-ranking.controller';

describe('public trainer ranking routes', () => {
	it('assigns global positions and requests fixed pages of 10 trainers, capped at five pages', async () => {
		const trainer = {
			id: 'user-11',
			username: 'trainer-11',
			createdAt: new Date('2026-01-01T00:00:00.000Z'),
			pokedexCount: 2,
			averagePokemonLevel: 4.5,
		};
		const findTrainerRanking = jest.fn().mockResolvedValue({
			total: 51,
			trainers: [trainer],
		});
		const moduleRef = await Test.createTestingModule({
			providers: [
				GetTrainerRankingUseCase,
				{ provide: UsersRepository, useValue: { findTrainerRanking } },
			],
		}).compile();

		await expect(moduleRef.get(GetTrainerRankingUseCase).execute(2)).resolves.toEqual({
			page: 2,
			pageSize: 10,
			total: 51,
			totalPages: TRAINER_RANKING_MAX_PAGES,
			trainers: [{ position: 11, ...trainer }],
		});
		expect(findTrainerRanking).toHaveBeenCalledWith(2, 10);
		await moduleRef.close();
	});

	it('returns not found for a trainer absent from the global ranking', async () => {
		const moduleRef = await Test.createTestingModule({
			providers: [
				GetRankedTrainerProfileUseCase,
				{
					provide: UsersRepository,
					useValue: { findRankedTrainerProfile: jest.fn().mockResolvedValue(null) },
				},
			],
		}).compile();

		await expect(
			moduleRef.get(GetRankedTrainerProfileUseCase).execute('missing-user'),
		).rejects.toBeInstanceOf(NotFoundException);
		await moduleRef.close();
	});

	it('returns a paginated ranking and validates the page number', async () => {
		const ranking = {
			page: 2,
			pageSize: 10,
			total: 51,
			totalPages: 5,
			trainers: [{
				position: 11,
				id: 'user-11',
				username: 'trainer-11',
				pokedexCount: 2,
				averagePokemonLevel: 4.5,
			}],
		};
		const execute = jest.fn().mockResolvedValue(ranking);
		const moduleRef = await Test.createTestingModule({
			controllers: [TrainerRankingController],
			providers: [
				{ provide: GetTrainerRankingUseCase, useValue: { execute } },
				{ provide: GetRankedTrainerProfileUseCase, useValue: { execute: jest.fn() } },
			],
		}).compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		app.setGlobalPrefix('api');
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
		await app.init();

		try {
			const response = await app.inject({
				method: 'GET',
				url: '/api/ranking?page=2',
			});
			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual(ranking);
			expect(execute).toHaveBeenCalledWith(2);

			const firstPage = await app.inject({
				method: 'GET',
				url: '/api/ranking',
			});
			expect(firstPage.statusCode).toBe(200);
			expect(execute).toHaveBeenLastCalledWith(1);

			const invalidPage = await app.inject({
				method: 'GET',
				url: '/api/ranking?page=0',
			});
			expect(invalidPage.statusCode).toBe(400);

			const pageAboveMaximum = await app.inject({
				method: 'GET',
				url: '/api/ranking?page=6',
			});
			expect(pageAboveMaximum.statusCode).toBe(400);
			expect(execute).toHaveBeenCalledTimes(2);
		} finally {
			await app.close();
		}
	});

	it('returns a trainer public profile, current party, and Pokédex count', async () => {
		const profile = {
			position: 1,
			id: 'user-1',
			username: 'ash',
			createdAt: '2026-01-01T00:00:00.000Z',
			pokedexCount: 10,
			averagePokemonLevel: 15,
			party: [{ id: 'owned-pokemon-1', level: 15 }],
		};
		const execute = jest.fn().mockResolvedValue(profile);
		const moduleRef = await Test.createTestingModule({
			controllers: [TrainerRankingController],
			providers: [
				{ provide: GetTrainerRankingUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetRankedTrainerProfileUseCase, useValue: { execute } },
			],
		}).compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		app.setGlobalPrefix('api');
		await app.init();

		try {
			const response = await app.inject({
				method: 'GET',
				url: '/api/ranking/user-1',
			});
			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual(profile);
			expect(execute).toHaveBeenCalledWith('user-1');
		} finally {
			await app.close();
		}
	});
});
