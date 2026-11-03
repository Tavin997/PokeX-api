import { Controller, Get, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { CreateRoomUseCase } from '../../application/use-cases/create-room.use-case';
import { RoomRepository } from '../../domain/repositories/room.repository';

@Controller('rooms')
@UseGuards(JwtAuthGuard)
export class RoomsController {
	constructor(
		private readonly createRoomUseCase: CreateRoomUseCase,
		private readonly roomRepository: RoomRepository,
	) {}

	@Post()
	create(@Req() request: { user: AuthenticatedUser }) {
		return this.createRoomUseCase.execute(request.user.sub);
	}

	@Get(':roomCode')
	async getRoom(
		@Param('roomCode') roomCode: string,
		@Req() request: { user: AuthenticatedUser },
	) {
		const room = await this.roomRepository.findByCode(roomCode);
		if (!room || !room.members.some((member) => member.userId === request.user.sub)) {
			throw new NotFoundException('Sala não encontrada');
		}
		return {
			id: room.id,
			code: room.code,
			status: room.status,
			createdAt: room.createdAt,
			members: room.members.map(({ user, slot }) => ({ ...user, slot })),
			rematchRequestedBy: room.rematchRequestedBy,
		};
	}
}