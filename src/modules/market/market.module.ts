import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AcceptTradeOfferUseCase } from './application/use-cases/accept-trade-offer.use-case';
import { CancelTradeOfferUseCase } from './application/use-cases/cancel-trade-offer.use-case';
import { CreateTradeOfferUseCase } from './application/use-cases/create-trade-offer.use-case';
import { BuySaleListingUseCase } from './application/use-cases/buy-sale-listing.use-case';
import { CancelSaleListingUseCase } from './application/use-cases/cancel-sale-listing.use-case';
import { CreateSaleListingUseCase } from './application/use-cases/create-sale-listing.use-case';
import { ListSaleListingsUseCase } from './application/use-cases/list-sale-listings.use-case';
import { ListTradeOffersUseCase } from './application/use-cases/list-trade-offers.use-case';
import { BuyItemListingUseCase } from './application/use-cases/buy-item-listing.use-case';
import { BuyShopItemUseCase } from './application/use-cases/buy-shop-item.use-case';
import { CancelItemListingUseCase } from './application/use-cases/cancel-item-listing.use-case';
import { CreateItemListingUseCase } from './application/use-cases/create-item-listing.use-case';
import { ListItemListingsUseCase } from './application/use-cases/list-item-listings.use-case';
import { ListShopItemsUseCase } from './application/use-cases/list-shop-items.use-case';
import { ItemMarketRepository } from './domain/repositories/item-market.repository';
import { MarketRepository } from './domain/repositories/market.repository';
import { PrismaItemMarketRepository } from './infrastructure/repositories/prisma-item-market.repository';
import { PrismaMarketRepository } from './infrastructure/repositories/prisma-market.repository';
import { MarketController } from './presentation/controllers/market.controller';

@Module({
	imports: [AuthModule],
	controllers: [MarketController],
	providers: [
		ListSaleListingsUseCase,
		CreateSaleListingUseCase,
		BuySaleListingUseCase,
		CancelSaleListingUseCase,
		ListTradeOffersUseCase,
		CreateTradeOfferUseCase,
		AcceptTradeOfferUseCase,
		CancelTradeOfferUseCase,
		ListShopItemsUseCase,
		BuyShopItemUseCase,
		ListItemListingsUseCase,
		CreateItemListingUseCase,
		BuyItemListingUseCase,
		CancelItemListingUseCase,
		PrismaMarketRepository,
		{ provide: MarketRepository, useExisting: PrismaMarketRepository },
		PrismaItemMarketRepository,
		{ provide: ItemMarketRepository, useExisting: PrismaItemMarketRepository },
	],
})
export class MarketModule {}
