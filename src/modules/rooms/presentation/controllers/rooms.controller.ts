import { Controller, Post } from '@nestjs/common';
import { CreateRoomUseCase } from '../../application/use-cases/create-room.use-case';

@Controller('rooms')
export class RoomsController {
	constructor(private readonly createRoomUseCase: CreateRoomUseCase) {}

	@Post()
	create() {
		return this.createRoomUseCase.execute();
	}
}