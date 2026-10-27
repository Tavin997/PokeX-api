import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PokemonModule } from '../pokemon/pokemon.module';
import { AddPokemonToPartyUseCase } from './application/use-cases/add-pokemon-to-party.use-case';
import { AssignStarterPokemonUseCase } from './application/use-cases/assign-starter-pokemon.use-case';
import { CapturePokemonUseCase } from './application/use-cases/capture-pokemon.use-case';
import { GetUserPartyUseCase } from './application/use-cases/get-user-party.use-case';
import { GetUserPokemonUseCase } from './application/use-cases/get-user-pokemon.use-case';
import { GetUserPokedexUseCase } from './application/use-cases/get-user-pokedex.use-case';
import { GetUserProfileUseCase } from './application/use-cases/get-user-profile.use-case';
import { RemovePokemonFromPartyUseCase } from './application/use-cases/remove-pokemon-from-party.use-case';
import { PrismaUsersRepository } from './infrastructure/repositories/prisma-users.repository';
import { UsersRepository } from './domain/repositories/users.repository';
import { UsersController } from './presentation/controllers/users.controller';

@Module({
	imports: [AuthModule, PokemonModule],
	controllers: [UsersController],
	providers: [
		AssignStarterPokemonUseCase,
		CapturePokemonUseCase,
		AddPokemonToPartyUseCase,
		RemovePokemonFromPartyUseCase,
		GetUserPokemonUseCase,
		GetUserPartyUseCase,
		GetUserPokedexUseCase,
		GetUserProfileUseCase,
		PrismaUsersRepository,
		{ provide: UsersRepository, useExisting: PrismaUsersRepository },
	],
})
export class UsersModule {}
