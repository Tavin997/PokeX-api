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
import { BuyItemListingUseCase } from '../../application/use-cases/buy-item-listing.use-case';
import { BuyShopItemUseCase } from '../../application/use-cases/buy-shop-item.use-case';
import { CancelItemListingUseCase } from '../../application/use-cases/cancel-item-listing.use-case';
import { CreateItemListingUseCase } from '../../application/use-cases/create-item-listing.use-case';
import { ListItemListingsUseCase } from '../../application/use-cases/list-item-listings.use-case';
import { ListShopItemsUseCase } from '../../application/use-cases/list-shop-items.use-case';
import {
	AcceptTradeOfferDto,
	BuyShopItemDto,
	CreateItemListingDto,
	CreateSaleListingDto,
	CreateTradeOfferDto,
} from '../dto/market.dto';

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
		private readonly listShopItemsUseCase: ListShopItemsUseCase,
		private readonly buyShopItemUseCase: BuyShopItemUseCase,
		private readonly listItemListingsUseCase: ListItemListingsUseCase,
		private readonly createItemListingUseCase: CreateItemListingUseCase,
		private readonly buyItemListingUseCase: BuyItemListingUseCase,
		private readonly cancelItemListingUseCase: CancelItemListingUseCase,
	) {}

	@Get('shop')
	listShop(@Req() request: { user: AuthenticatedUser }) {
		return this.listShopItemsUseCase.execute(request.user.sub);
	}

	@Post('shop/buy')
	@HttpCode(HttpStatus.OK)
	buyFromShop(
		@Req() request: { user: AuthenticatedUser },
		@Body() body: BuyShopItemDto,
	) {
		return this.buyShopItemUseCase.execute(request.user.sub, body.itemId, body.quantity);
	}

	@Get('items')
	listItems(@Req() request: { user: AuthenticatedUser }) {
		return this.listItemListingsUseCase.execute(request.user.sub);
	}

	@Get('items/mine')
	listMyItems(@Req() request: { user: AuthenticatedUser }) {
		return this.listItemListingsUseCase.listMine(request.user.sub);
	}

	@Post('items')
	createItemListing(
		@Req() request: { user: AuthenticatedUser },
		@Body() body: CreateItemListingDto,
	) {
		return this.createItemListingUseCase.execute(request.user.sub, body.itemId, body.quantity, body.price);
	}

	@Post('items/:listingId/buy')
	@HttpCode(HttpStatus.OK)
	buyItemListing(
		@Req() request: { user: AuthenticatedUser },
		@Param('listingId') listingId: string,
	) {
		return this.buyItemListingUseCase.execute(request.user.sub, listingId);
	}

	@Delete('items/:listingId')
	cancelItemListing(
		@Req() request: { user: AuthenticatedUser },
		@Param('listingId') listingId: string,
	) {
		return this.cancelItemListingUseCase.execute(request.user.sub, listingId);
	}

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
