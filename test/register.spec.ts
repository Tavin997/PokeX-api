import { ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { RegisterUseCase } from '../src/modules/auth/application/use-cases/register.use-case';
import { UserRepository } from '../src/modules/auth/domain/repositories/user.repository';

describe('user registration', () => {
	it.each([
		{ target: ['username'], message: 'Username já está em uso' },
		{ target: ['email'], message: 'E-mail já está em uso' },
	])('returns 409 when a concurrent registration takes the $target', async ({ target, message }) => {
		const create = jest.fn().mockRejectedValue(
			new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
				code: 'P2002',
				clientVersion: 'test',
				meta: { target },
			}),
		);
		const moduleRef = await Test.createTestingModule({
			providers: [
				RegisterUseCase,
				{
					provide: UserRepository,
					useValue: {
						findByUsername: jest.fn().mockResolvedValue(null),
						findByEmail: jest.fn().mockResolvedValue(null),
						create,
					},
				},
				{ provide: JwtService, useValue: { signAsync: jest.fn() } },
			],
		}).compile();

		const registration = moduleRef.get(RegisterUseCase).execute({
			username: 'ash',
			email: 'ash@example.com',
			password: 'senha1234',
		});

		await expect(registration).rejects.toBeInstanceOf(ConflictException);
		await expect(registration).rejects.toThrow(message);
		await moduleRef.close();
	});
});
