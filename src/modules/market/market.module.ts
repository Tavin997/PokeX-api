import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AcceptTradeOfferUseCase } from './application/use-cases/accept-trade-offer.use-case';
import { CancelTradeOfferUseCase } from './application/use-cases/cancel-trade-offer.use-case';
import { CreateTradeOfferUseCase } from './application/use-cases/create-trade-offer.use-case';
import { GetMarketShopUseCase } from './application/use-cases/get-market-shop.use-case';
import { ListTradeOffersUseCase } from './application/use-cases/list-trade-offers.use-case';
import { PurchaseMarketPokemonUseCase } from './application/use-cases/purchase-market-pokemon.use-case';
import { MarketRepository } from './domain/repositories/market.repository';
import { PrismaMarketRepository } from './infrastructure/repositories/prisma-market.repository';
import { MarketController } from './presentation/controllers/market.controller';

@Module({
	imports: [AuthModule],
	controllers: [MarketController],
	providers: [
		GetMarketShopUseCase,
		PurchaseMarketPokemonUseCase,
		ListTradeOffersUseCase,
		CreateTradeOfferUseCase,
		AcceptTradeOfferUseCase,
		CancelTradeOfferUseCase,
		PrismaMarketRepository,
		{ provide: MarketRepository, useExisting: PrismaMarketRepository },
	],
})
export class MarketModule {}
