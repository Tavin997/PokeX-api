import { Module } from '@nestjs/common';
import { CreateRoomUseCase } from './application/use-cases/create-room.use-case';
import { GenerateRoguelikeMapUseCase } from './application/use-cases/generate-roguelike-map.use-case';
import { PrismaRoomRepository } from './infrastructure/repositories/prisma-room.repository';
import { RoomRepository } from './domain/repositories/room.repository';
import { RoomsController } from './presentation/controllers/rooms.controller';
import { RoomsGateway } from './presentation/gateways/rooms.gateway';

@Module({
	controllers: [RoomsController],
	providers: [
		CreateRoomUseCase,
		GenerateRoguelikeMapUseCase,
		PrismaRoomRepository,
		RoomsGateway,
		{ provide: RoomRepository, useExisting: PrismaRoomRepository },
	],
})
export class RoomsModule {}
