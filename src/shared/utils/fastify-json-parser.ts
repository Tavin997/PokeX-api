import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { RawServerDefault } from 'fastify';

export function allowEmptyJsonBodies(app: NestFastifyApplication): void {
	const fastify = app.getHttpAdapter().getInstance();
	const defaultJsonParser = fastify.getDefaultJsonParser('error', 'error');

	fastify.removeContentTypeParser('application/json');
	app.useBodyParser<RawServerDefault>(
		'application/json',
		{},
		(request, body, done) => {
			if (body.length === 0) {
				done(null, {});
				return;
			}

			defaultJsonParser(request, body.toString(), done);
		},
	);
}
