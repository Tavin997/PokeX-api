import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PokemonModule } from '../pokemon/pokemon.module';
import { ChooseShopPerkUseCase } from './application/use-cases/choose-shop-perk.use-case';
import { CreateRoomUseCase } from './application/use-cases/create-room.use-case';
import { AbandonUserMapUseCase } from './application/use-cases/abandon-user-map.use-case';
import { CompleteUserMapUseCase } from './application/use-cases/complete-user-map.use-case';
import { DefeatUserMapUseCase } from './application/use-cases/defeat-user-map.use-case';
import { CreateUserMapUseCase } from './application/use-cases/create-user-map.use-case';
import { EnterMapNodeUseCase } from './application/use-cases/enter-map-node.use-case';
import { GenerateRoguelikeMapUseCase } from './application/use-cases/generate-roguelike-map.use-case';
import { GetMapProgressUseCase } from './application/use-cases/get-map-progress.use-case';
import { GetUserMapUseCase } from './application/use-cases/get-user-map.use-case';
import { GetUserCampaignHistoryUseCase } from './application/use-cases/get-user-campaign-history.use-case';
import { HasPendingCampaignUseCase } from './application/use-cases/has-pending-campaign.use-case';
import { LeaveRoomUseCase } from './application/use-cases/leave-room.use-case';
import { ListGymsUseCase } from './application/use-cases/list-gyms.use-case';
import { OnlineBattleUseCase } from './application/use-cases/online-battle.use-case';
import { RematchRoomUseCase } from './application/use-cases/rematch-room.use-case';
import { RoguelikeBattleUseCase } from './application/use-cases/roguelike-battle.use-case';
import { PrismaRoomRepository } from './infrastructure/repositories/prisma-room.repository';
import { PrismaUserMapRepository } from './infrastructure/repositories/prisma-user-map.repository';
import { RoomRepository } from './domain/repositories/room.repository';
import { RoomsController } from './presentation/controllers/rooms.controller';
import { GameMapController } from './presentation/controllers/game-map.controller';
import { RoomsGateway } from './presentation/gateways/rooms.gateway';
import { UserMapRepository } from './domain/repositories/user-map.repository';
import { UserMapProgressCleanupService } from './application/user-map-progress-cleanup.service';

@Module({
	imports: [AuthModule, PokemonModule],
	controllers: [RoomsController, GameMapController],
	providers: [
		CreateRoomUseCase,
		ChooseShopPerkUseCase,
		AbandonUserMapUseCase,
		CompleteUserMapUseCase,
		DefeatUserMapUseCase,
		CreateUserMapUseCase,
		EnterMapNodeUseCase,
		GenerateRoguelikeMapUseCase,
		GetMapProgressUseCase,
		GetUserMapUseCase,
		GetUserCampaignHistoryUseCase,
		HasPendingCampaignUseCase,
		RoguelikeBattleUseCase,
		OnlineBattleUseCase,
		LeaveRoomUseCase,
		RematchRoomUseCase,
		ListGymsUseCase,
		PrismaRoomRepository,
		PrismaUserMapRepository,
		RoomsGateway,
		UserMapProgressCleanupService,
		{ provide: RoomRepository, useExisting: PrismaRoomRepository },
		{ provide: UserMapRepository, useExisting: PrismaUserMapRepository },
	],
})
export class RoomsModule {}
