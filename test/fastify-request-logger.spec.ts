import { Controller, Get, Module } from '@nestjs/common';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { logRequests } from '../src/shared/utils/fastify-request-logger';

@Controller()
class RequestLoggerTestController {
	@Get('health')
	health() {
		return { status: 'ok' };
	}
}

@Module({ controllers: [RequestLoggerTestController] })
class RequestLoggerTestModule {}

describe('Fastify request logger', () => {
	it('logs the method and path for each request without query parameters', async () => {
		const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
		const moduleRef = await Test.createTestingModule({
			imports: [RequestLoggerTestModule],
		}).compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		logRequests(app);
		await app.init();

		try {
			await app.inject({ method: 'GET', url: '/health?token=secret' });

			expect(log).toHaveBeenCalledTimes(1);
			expect(log).toHaveBeenCalledWith('[HTTP] GET /health');
		} finally {
			await app.close();
			log.mockRestore();
		}
	});
});
