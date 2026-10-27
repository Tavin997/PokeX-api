import { Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { CreateUserMapUseCase } from '../../application/use-cases/create-user-map.use-case';
import { EnterMapNodeUseCase } from '../../application/use-cases/enter-map-node.use-case';
import { GetMapProgressUseCase } from '../../application/use-cases/get-map-progress.use-case';
import { GetUserMapUseCase } from '../../application/use-cases/get-user-map.use-case';
import {
	EnterMapNodeResponseDto,
	MapProgressDto,
	RoguelikeMapDto,
} from '../dto/roguelike-map.dto';
import { AuthenticatedUser, JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';

@Controller('game/map')
@UseGuards(JwtAuthGuard)
export class GameMapController {
	constructor(
		private readonly createUserMapUseCase: CreateUserMapUseCase,
		private readonly getUserMapUseCase: GetUserMapUseCase,
		private readonly getMapProgressUseCase: GetMapProgressUseCase,
		private readonly enterMapNodeUseCase: EnterMapNodeUseCase,
	) {}

	@Post()
	async createMap(
		@Req() request: { user: AuthenticatedUser },
	): Promise<RoguelikeMapDto> {
		const map = await this.createUserMapUseCase.execute(request.user.sub);
		return Object.assign(new RoguelikeMapDto(), map);
	}

	@Get()
	async getMap(
		@Req() request: { user: AuthenticatedUser },
	): Promise<RoguelikeMapDto> {
		const map = await this.getUserMapUseCase.execute(request.user.sub);
		return Object.assign(new RoguelikeMapDto(), map);
	}

	@Get('progress')
	async getMapProgress(
		@Req() request: { user: AuthenticatedUser },
	): Promise<MapProgressDto> {
		const progress = await this.getMapProgressUseCase.execute(request.user.sub);
		return Object.assign(new MapProgressDto(), progress);
	}

	@Post('nodes/:nodeId/enter')
	async enterMapNode(
		@Param('nodeId') nodeId: string,
		@Req() request: { user: AuthenticatedUser },
	): Promise<EnterMapNodeResponseDto> {
		const result = await this.enterMapNodeUseCase.execute(request.user.sub, nodeId);
		return Object.assign(new EnterMapNodeResponseDto(), result);
	}
}
