import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { StringValue } from 'ms';
import { LoginUseCase } from './application/use-cases/login.use-case';
import { RegisterUseCase } from './application/use-cases/register.use-case';
import { PrismaUserRepository } from './infrastructure/repositories/prisma-user.repository';
import { UserRepository } from './domain/repositories/user.repository';
import { AuthController } from './presentation/controllers/auth.controller';

@Module({
	imports: [
		JwtModule.registerAsync({
			imports: [ConfigModule],
			inject: [ConfigService],
			useFactory: (configService: ConfigService) => ({
				secret: configService.getOrThrow<string>('JWT_SECRET'),
				signOptions: {
					expiresIn: (configService.get<string>('JWT_EXPIRES_IN') ??
					'1d') as StringValue,
				},
			}),
		}),
	],
	exports: [JwtModule],
	controllers: [AuthController],
	providers: [
		LoginUseCase,
		RegisterUseCase,
		PrismaUserRepository,
		{ provide: UserRepository, useExisting: PrismaUserRepository },
	],
})
export class AuthModule {}
