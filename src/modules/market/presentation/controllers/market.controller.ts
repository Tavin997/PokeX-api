import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	Post,
	Req,
	UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser, JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { AcceptTradeOfferUseCase } from '../../application/use-cases/accept-trade-offer.use-case';
import { CancelTradeOfferUseCase } from '../../application/use-cases/cancel-trade-offer.use-case';
import { CreateTradeOfferUseCase } from '../../application/use-cases/create-trade-offer.use-case';
import { GetMarketShopUseCase } from '../../application/use-cases/get-market-shop.use-case';
import { ListTradeOffersUseCase } from '../../application/use-cases/list-trade-offers.use-case';
import { PurchaseMarketPokemonUseCase } from '../../application/use-cases/purchase-market-pokemon.use-case';
import { AcceptTradeOfferDto, CreateTradeOfferDto, PurchaseMarketItemDto } from '../dto/market.dto';

@Controller('market')
@UseGuards(JwtAuthGuard)
export class MarketController {
	constructor(
		private readonly getMarketShopUseCase: GetMarketShopUseCase,
		private readonly purchaseMarketPokemonUseCase: PurchaseMarketPokemonUseCase,
		private readonly listTradeOffersUseCase: ListTradeOffersUseCase,
		private readonly createTradeOfferUseCase: CreateTradeOfferUseCase,
		private readonly acceptTradeOfferUseCase: AcceptTradeOfferUseCase,
		private readonly cancelTradeOfferUseCase: CancelTradeOfferUseCase,
	) {}

	@Get('shop')
	getShop(@Req() request: { user: AuthenticatedUser }) {
		return this.getMarketShopUseCase.execute(request.user.sub);
	}

	@Post('shop/purchases')
	purchase(
		@Req() request: { user: AuthenticatedUser },
		@Body() body: PurchaseMarketItemDto,
	) {
		return this.purchaseMarketPokemonUseCase.execute(request.user.sub, body.pokemonId);
	}

	@Get('trades')
	listTrades(@Req() request: { user: AuthenticatedUser }) {
		return this.listTradeOffersUseCase.execute(request.user.sub);
	}

	@Get('trades/mine')
	listMyTrades(@Req() request: { user: AuthenticatedUser }) {
		return this.listTradeOffersUseCase.listMine(request.user.sub);
	}

	@Post('trades')
	createTrade(
		@Req() request: { user: AuthenticatedUser },
		@Body() body: CreateTradeOfferDto,
	) {
		return this.createTradeOfferUseCase.execute(
			request.user.sub,
			body.userPokemonId,
			body.requestedPokemonId,
		);
	}

	@Post('trades/:offerId/accept')
	@HttpCode(HttpStatus.OK)
	acceptTrade(
		@Req() request: { user: AuthenticatedUser },
		@Param('offerId') offerId: string,
		@Body() body: AcceptTradeOfferDto,
	) {
		return this.acceptTradeOfferUseCase.execute(request.user.sub, offerId, body.userPokemonId ?? null);
	}

	@Delete('trades/:offerId')
	cancelTrade(
		@Req() request: { user: AuthenticatedUser },
		@Param('offerId') offerId: string,
	) {
		return this.cancelTradeOfferUseCase.execute(request.user.sub, offerId);
	}
}
