import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { ListGameUpdatesUseCase } from '../src/modules/news/application/use-cases/list-game-updates.use-case';
import { GAME_UPDATE_CHANGE_TYPES, readGameUpdateChanges } from '../src/modules/news/domain/entities/game-update.entity';
import { NewsRepository } from '../src/modules/news/domain/repositories/news.repository';
import { PrismaNewsRepository } from '../src/modules/news/infrastructure/repositories/prisma-news.repository';
import { NewsController } from '../src/modules/news/presentation/controllers/news.controller';

const gameUpdates = require('../prisma/game-updates.json') as Array<{
	version: string;
	date: string;
	title: string;
	summary: string;
	changes: Array<{ type: string; text: string }>;
}>;

function update(version: string, id: string) {
	return {
		id,
		version,
		title: `Versão ${version}`,
		summary: 'Resumo',
		changes: [{ type: 'NEW' as const, text: 'Algo novo' }],
		publishedAt: new Date('2026-11-07T00:00:00.000Z'),
	};
}

describe('game news', () => {
	it('keeps a valid changelog, newest first', () => {
		const versions = gameUpdates.map(({ version }) => version);
		expect(new Set(versions).size).toBe(versions.length);
		const dates = gameUpdates.map(({ date }) => date);
		expect([...dates].sort().reverse()).toEqual(dates);
		for (const entry of gameUpdates) {
			expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			expect(entry.title.length).toBeGreaterThan(0);
			expect(entry.summary.length).toBeGreaterThan(0);
			expect(entry.changes.length).toBeGreaterThan(0);
			for (const change of entry.changes) {
				expect(GAME_UPDATE_CHANGE_TYPES).toContain(change.type);
				expect(change.text.length).toBeGreaterThan(0);
			}
		}
	});

	it('returns a page and the cursor of the next one', async () => {
		const findUpdates = jest.fn().mockResolvedValue([update('0.6.0', 'id-6'), update('0.5.0', 'id-5'), update('0.4.0', 'id-4')]);
		const useCase = new ListGameUpdatesUseCase({ findUpdates } as unknown as NewsRepository);

		const page = await useCase.execute(2, 'id-7');

		expect(findUpdates).toHaveBeenCalledWith(3, 'id-7');
		expect(page.updates.map(({ version }) => version)).toEqual(['0.6.0', '0.5.0']);
		expect(page.nextCursor).toBe('id-5');
	});

	it('has no next cursor on the last page', async () => {
		const findUpdates = jest.fn().mockResolvedValue([update('0.1.0', 'id-1')]);
		const useCase = new ListGameUpdatesUseCase({ findUpdates } as unknown as NewsRepository);

		await expect(useCase.execute(2)).resolves.toMatchObject({ nextCursor: null });
	});

	it('pages after the cursor, newest first, and drops malformed changes', async () => {
		const findMany = jest.fn().mockResolvedValue([{
			...update('0.6.0', 'id-6'),
			changes: [{ type: 'FIX', text: 'Corrigido' }, { type: 'OTHER', text: 'x' }, 'texto solto'],
		}]);
		const moduleRef = await Test.createTestingModule({
			providers: [PrismaNewsRepository, { provide: PrismaService, useValue: { gameUpdate: { findMany } } }],
		}).compile();
		const repository = moduleRef.get(PrismaNewsRepository);

		const [first] = await repository.findUpdates(6, 'id-7');

		expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
			orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
			take: 6,
			cursor: { id: 'id-7' },
			skip: 1,
		}));
		expect(first.changes).toEqual([{ type: 'FIX', text: 'Corrigido' }]);

		await repository.findUpdates(6);
		expect(findMany).toHaveBeenLastCalledWith(expect.not.objectContaining({ cursor: expect.anything() }));
		expect(readGameUpdateChanges(null)).toEqual([]);
		await moduleRef.close();
	});

	it('serves the route publicly with a default limit and validates the query', async () => {
		const execute = jest.fn().mockResolvedValue({ updates: [], nextCursor: null });
		const moduleRef = await Test.createTestingModule({
			controllers: [NewsController],
			providers: [{ provide: ListGameUpdatesUseCase, useValue: { execute } }],
		}).compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
		await app.init();

		try {
			const response = await app.inject({ method: 'GET', url: '/news' });
			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual({ updates: [], nextCursor: null });
			expect(execute).toHaveBeenLastCalledWith(5, undefined);

			const cursor = 'a8ec60b0-71c5-413c-92f9-c1622c9f49c3';
			await app.inject({ method: 'GET', url: `/news?limit=10&cursor=${cursor}` });
			expect(execute).toHaveBeenLastCalledWith(10, cursor);

			for (const query of ['limit=0', 'limit=21', 'limit=dez', 'cursor=abc']) {
				const invalid = await app.inject({ method: 'GET', url: `/news?${query}` });
				expect(invalid.statusCode).toBe(400);
			}
			expect(execute).toHaveBeenCalledTimes(2);
		} finally {
			await app.close();
		}
	});
});
