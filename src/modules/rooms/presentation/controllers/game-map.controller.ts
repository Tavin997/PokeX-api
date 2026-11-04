import {
	Body,
	Controller,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	Post,
	Req,
	UseGuards,
} from '@nestjs/common';
import { AbandonUserMapUseCase } from '../../application/use-cases/abandon-user-map.use-case';
import { CompleteUserMapUseCase } from '../../application/use-cases/complete-user-map.use-case';
import { DefeatUserMapUseCase } from '../../application/use-cases/defeat-user-map.use-case';
import { CreateUserMapUseCase } from '../../application/use-cases/create-user-map.use-case';
import { EnterMapNodeUseCase } from '../../application/use-cases/enter-map-node.use-case';
import { GetMapProgressUseCase } from '../../application/use-cases/get-map-progress.use-case';
import {
	HasPendingCampaignUseCase,
	PendingCampaignResponse,
} from '../../application/use-cases/has-pending-campaign.use-case';
import { GetUserMapUseCase } from '../../application/use-cases/get-user-map.use-case';
import { GymStatus, ListGymsUseCase } from '../../application/use-cases/list-gyms.use-case';
import { GetUserCampaignHistoryUseCase } from '../../application/use-cases/get-user-campaign-history.use-case';
import { CampaignHistoryEntry } from '../../application/use-cases/get-user-campaign-history.use-case';
import {
	BattleStateResponse,
	BattleCaptureResponse,
	BattleTurnResponse,
	RoguelikeBattleUseCase,
} from '../../application/use-cases/roguelike-battle.use-case';
import {
	BattleTurnDto,
	CaptureBattlePokemonDto,
	ChooseShopPerkDto,
	StartBattleDto,
	UseBattleItemDto,
} from '../dto/battle.dto';
import {
	ChooseShopPerkUseCase,
	ShopPerkChoiceResponse,
} from '../../application/use-cases/choose-shop-perk.use-case';
import {
	CreateMapDto,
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
		private readonly completeUserMapUseCase: CompleteUserMapUseCase,
		private readonly defeatUserMapUseCase: DefeatUserMapUseCase,
		private readonly abandonUserMapUseCase: AbandonUserMapUseCase,
		private readonly getUserCampaignHistoryUseCase: GetUserCampaignHistoryUseCase,
		private readonly hasPendingCampaignUseCase: HasPendingCampaignUseCase,
		private readonly getMapProgressUseCase: GetMapProgressUseCase,
		private readonly enterMapNodeUseCase: EnterMapNodeUseCase,
		private readonly roguelikeBattleUseCase: RoguelikeBattleUseCase,
		private readonly chooseShopPerkUseCase: ChooseShopPerkUseCase,
		private readonly listGymsUseCase: ListGymsUseCase,
	) {}

	@Post()
	async createMap(
		@Req() request: { user: AuthenticatedUser },
		@Body() body: CreateMapDto,
	): Promise<RoguelikeMapDto> {
		const map = await this.createUserMapUseCase.execute(request.user.sub, body?.gym ?? 1);
		return Object.assign(new RoguelikeMapDto(), map);
	}

	@Get('gyms')
	listGyms(@Req() request: { user: AuthenticatedUser }): Promise<{ gyms: GymStatus[] }> {
		return this.listGymsUseCase.execute(request.user.sub);
	}

	@Post('complete')
	@HttpCode(HttpStatus.OK)
	completeMap(@Req() request: { user: AuthenticatedUser }): Promise<CampaignHistoryEntry> {
		return this.completeUserMapUseCase.execute(request.user.sub);
	}

	@Post('abandon')
	@HttpCode(HttpStatus.OK)
	abandonMap(@Req() request: { user: AuthenticatedUser }): Promise<CampaignHistoryEntry> {
		return this.abandonUserMapUseCase.execute(request.user.sub);
	}

	@Post('defeat')
	@HttpCode(HttpStatus.OK)
	defeatMap(@Req() request: { user: AuthenticatedUser }): Promise<CampaignHistoryEntry> {
		return this.defeatUserMapUseCase.execute(request.user.sub);
	}

	@Get('history')
	getCampaignHistory(
		@Req() request: { user: AuthenticatedUser },
	): Promise<CampaignHistoryEntry[]> {
		return this.getUserCampaignHistoryUseCase.execute(request.user.sub);
	}

	@Get('pending')
	getPendingCampaign(
		@Req() request: { user: AuthenticatedUser },
	): Promise<PendingCampaignResponse> {
		return this.hasPendingCampaignUseCase.execute(request.user.sub);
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

	@Get('battle')
	getBattle(@Req() request: { user: AuthenticatedUser }): Promise<BattleStateResponse> {
		return this.roguelikeBattleUseCase.get(request.user.sub);
	}

	@Post('battle/start')
	startBattle(
		@Body() body: StartBattleDto,
		@Req() request: { user: AuthenticatedUser },
	): Promise<BattleStateResponse> {
		return this.roguelikeBattleUseCase.start(request.user.sub, body.userPokemonId);
	}

	@Post('battle/turn')
	takeBattleTurn(
		@Body() body: BattleTurnDto,
		@Req() request: { user: AuthenticatedUser },
	): Promise<BattleTurnResponse> {
		return this.roguelikeBattleUseCase.turn(request.user.sub, body.moveId);
	}

	// An item from the bag instead of a move (the wild Pokémon still attacks).
	@Post('battle/item')
	@HttpCode(HttpStatus.OK)
	useBattleItem(
		@Body() body: UseBattleItemDto,
		@Req() request: { user: AuthenticatedUser },
	): Promise<BattleTurnResponse> {
		return this.roguelikeBattleUseCase.useItem(request.user.sub, body.itemId, body.userPokemonId ?? null, body.moveId ?? null);
	}

	@Post('battle/capture')
	captureBattlePokemon(
		@Body() body: CaptureBattlePokemonDto,
		@Req() request: { user: AuthenticatedUser },
	): Promise<BattleCaptureResponse> {
		return this.roguelikeBattleUseCase.captureAfterVictory(request.user.sub, body?.ball);
	}

	@Post('shop/choose')
	@HttpCode(HttpStatus.OK)
	chooseShopPerk(
		@Body() body: ChooseShopPerkDto,
		@Req() request: { user: AuthenticatedUser },
	): Promise<ShopPerkChoiceResponse> {
		return this.chooseShopPerkUseCase.execute(request.user.sub, body.perk, body.userPokemonId ?? null);
	}
}
