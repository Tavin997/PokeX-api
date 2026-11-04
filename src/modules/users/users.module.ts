import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PokemonModule } from '../pokemon/pokemon.module';
import { AddPokemonToPartyUseCase } from './application/use-cases/add-pokemon-to-party.use-case';
import { AssignStarterPokemonUseCase } from './application/use-cases/assign-starter-pokemon.use-case';
import { GetUserPartyUseCase } from './application/use-cases/get-user-party.use-case';
import { GetUserPokemonUseCase } from './application/use-cases/get-user-pokemon.use-case';
import { GetUserPokedexUseCase } from './application/use-cases/get-user-pokedex.use-case';
import { GetUserProfileUseCase } from './application/use-cases/get-user-profile.use-case';
import { GetRankedTrainerProfileUseCase } from './application/use-cases/get-ranked-trainer-profile.use-case';
import { GetTrainerMatchHistoryUseCase } from './application/use-cases/get-trainer-match-history.use-case';
import { GetTrainerRankingUseCase } from './application/use-cases/get-trainer-ranking.use-case';
import { MovePartyPokemonUseCase } from './application/use-cases/move-party-pokemon.use-case';
import { RemovePokemonFromPartyUseCase } from './application/use-cases/remove-pokemon-from-party.use-case';
import { SetPokemonMovesUseCase } from './application/use-cases/set-pokemon-moves.use-case';
import { PrismaUsersRepository } from './infrastructure/repositories/prisma-users.repository';
import { UsersRepository } from './domain/repositories/users.repository';
import { UsersController } from './presentation/controllers/users.controller';
import { TrainerRankingController } from './presentation/controllers/trainer-ranking.controller';

@Module({
	imports: [AuthModule, PokemonModule],
	controllers: [UsersController, TrainerRankingController],
	providers: [
		AssignStarterPokemonUseCase,
		AddPokemonToPartyUseCase,
		RemovePokemonFromPartyUseCase,
		MovePartyPokemonUseCase,
		SetPokemonMovesUseCase,
		GetUserPokemonUseCase,
		GetUserPartyUseCase,
		GetUserPokedexUseCase,
		GetUserProfileUseCase,
		GetTrainerRankingUseCase,
		GetRankedTrainerProfileUseCase,
		GetTrainerMatchHistoryUseCase,
		PrismaUsersRepository,
		{ provide: UsersRepository, useExisting: PrismaUsersRepository },
	],
})
export class UsersModule {}
