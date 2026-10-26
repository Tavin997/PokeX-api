import { Controller, Post } from '@nestjs/common';
import { CreateRoomUseCase } from '../../application/use-cases/create-room.use-case';
import { GenerateRoguelikeMapUseCase } from '../../application/use-cases/generate-roguelike-map.use-case';
import { RoguelikeMapDto } from '../dto/roguelike-map.dto';

@Controller('rooms')
export class RoomsController {
	constructor(
		private readonly createRoomUseCase: CreateRoomUseCase,
		private readonly generateRoguelikeMapUseCase: GenerateRoguelikeMapUseCase,
	) {}

	@Post()
	create() {
		return this.createRoomUseCase.execute();
	}

	@Post('map')
	generateMap(): RoguelikeMapDto {
		return Object.assign(new RoguelikeMapDto(), this.generateRoguelikeMapUseCase.execute());
	}
}