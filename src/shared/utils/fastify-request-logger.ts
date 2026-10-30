import { NestFastifyApplication } from '@nestjs/platform-fastify';

export function logRequests(app: NestFastifyApplication): void {
	const fastify = app.getHttpAdapter().getInstance();

	fastify.addHook('onRequest', async (request) => {
		const path = request.url.split('?')[0];
		console.log(`[HTTP] ${request.method} ${path}`);
	});
}
