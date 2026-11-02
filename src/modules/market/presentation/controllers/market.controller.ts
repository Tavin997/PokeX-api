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
import { BuySaleListingUseCase } from '../../application/use-cases/buy-sale-listing.use-case';
import { CancelSaleListingUseCase } from '../../application/use-cases/cancel-sale-listing.use-case';
import { CreateSaleListingUseCase } from '../../application/use-cases/create-sale-listing.use-case';
import { ListSaleListingsUseCase } from '../../application/use-cases/list-sale-listings.use-case';
import { ListTradeOffersUseCase } from '../../application/use-cases/list-trade-offers.use-case';
import { AcceptTradeOfferDto, CreateSaleListingDto, CreateTradeOfferDto } from '../dto/market.dto';

@Controller('market')
@UseGuards(JwtAuthGuard)
export class MarketController {
	constructor(
		private readonly listSaleListingsUseCase: ListSaleListingsUseCase,
		private readonly createSaleListingUseCase: CreateSaleListingUseCase,
		private readonly buySaleListingUseCase: BuySaleListingUseCase,
		private readonly cancelSaleListingUseCase: CancelSaleListingUseCase,
		private readonly listTradeOffersUseCase: ListTradeOffersUseCase,
		private readonly createTradeOfferUseCase: CreateTradeOfferUseCase,
		private readonly acceptTradeOfferUseCase: AcceptTradeOfferUseCase,
		private readonly cancelTradeOfferUseCase: CancelTradeOfferUseCase,
	) {}

	@Get('sales')
	listSales(@Req() request: { user: AuthenticatedUser }) {
		return this.listSaleListingsUseCase.execute(request.user.sub);
	}

	@Get('sales/mine')
	listMySales(@Req() request: { user: AuthenticatedUser }) {
		return this.listSaleListingsUseCase.listMine(request.user.sub);
	}

	@Post('sales')
	createSale(
		@Req() request: { user: AuthenticatedUser },
		@Body() body: CreateSaleListingDto,
	) {
		return this.createSaleListingUseCase.execute(request.user.sub, body.userPokemonId, body.price);
	}

	@Post('sales/:listingId/buy')
	@HttpCode(HttpStatus.OK)
	buySale(
		@Req() request: { user: AuthenticatedUser },
		@Param('listingId') listingId: string,
	) {
		return this.buySaleListingUseCase.execute(request.user.sub, listingId);
	}

	@Delete('sales/:listingId')
	cancelSale(
		@Req() request: { user: AuthenticatedUser },
		@Param('listingId') listingId: string,
	) {
		return this.cancelSaleListingUseCase.execute(request.user.sub, listingId);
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
