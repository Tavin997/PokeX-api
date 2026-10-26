import { Controller, Module, Post, Req } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { allowEmptyJsonBodies } from '../src/shared/utils/fastify-json-parser';

@Controller()
class ParserTestController {
	@Post('capture/:pokemonId')
	capture(@Req() request: { params: { pokemonId: string }; body: unknown }) {
		return { pokemonId: request.params.pokemonId, body: request.body };
	}

	@Post('json')
	json(@Req() request: { body: unknown }) {
		return request.body;
	}
}

@Module({ controllers: [ParserTestController] })
class ParserTestModule {}

describe('Fastify JSON body parser', () => {
	it('accepts an empty JSON body for routes without a request body', async () => {
		const app = await NestFactory.create<NestFastifyApplication>(
			ParserTestModule,
			new FastifyAdapter(),
		);
		allowEmptyJsonBodies(app);
		await app.init();

		const response = await app.inject({
			method: 'POST',
			url: '/capture/25',
			headers: { 'content-type': 'application/json' },
			payload: '',
		});

		expect(response.statusCode).toBe(201);
		expect(response.json()).toEqual({ pokemonId: '25', body: {} });
		await app.close();
	});

	it('keeps parsing valid JSON request bodies', async () => {
		const app = await NestFactory.create<NestFastifyApplication>(
			ParserTestModule,
			new FastifyAdapter(),
		);
		allowEmptyJsonBodies(app);
		await app.init();

		const response = await app.inject({
			method: 'POST',
			url: '/json',
			headers: { 'content-type': 'application/json' },
			payload: JSON.stringify({ pokemonId: 25 }),
		});

		expect(response.statusCode).toBe(201);
		expect(response.json()).toEqual({ pokemonId: 25 });
		await app.close();
	});
});
