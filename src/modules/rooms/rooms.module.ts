import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PokemonModule } from '../pokemon/pokemon.module';
import { CreateRoomUseCase } from './application/use-cases/create-room.use-case';
import { CreateUserMapUseCase } from './application/use-cases/create-user-map.use-case';
import { EnterMapNodeUseCase } from './application/use-cases/enter-map-node.use-case';
import { GenerateRoguelikeMapUseCase } from './application/use-cases/generate-roguelike-map.use-case';
import { GetMapProgressUseCase } from './application/use-cases/get-map-progress.use-case';
import { GetUserMapUseCase } from './application/use-cases/get-user-map.use-case';
import { RoguelikeBattleUseCase } from './application/use-cases/roguelike-battle.use-case';
import { PrismaRoomRepository } from './infrastructure/repositories/prisma-room.repository';
import { PrismaUserMapRepository } from './infrastructure/repositories/prisma-user-map.repository';
import { RoomRepository } from './domain/repositories/room.repository';
import { RoomsController } from './presentation/controllers/rooms.controller';
import { GameMapController } from './presentation/controllers/game-map.controller';
import { RoomsGateway } from './presentation/gateways/rooms.gateway';
import { UserMapRepository } from './domain/repositories/user-map.repository';

@Module({
	imports: [AuthModule, PokemonModule],
	controllers: [RoomsController, GameMapController],
	providers: [
		CreateRoomUseCase,
		CreateUserMapUseCase,
		EnterMapNodeUseCase,
		GenerateRoguelikeMapUseCase,
		GetMapProgressUseCase,
		GetUserMapUseCase,
		RoguelikeBattleUseCase,
		PrismaRoomRepository,
		PrismaUserMapRepository,
		RoomsGateway,
		{ provide: RoomRepository, useExisting: PrismaRoomRepository },
		{ provide: UserMapRepository, useExisting: PrismaUserMapRepository },
	],
})
export class RoomsModule {}
