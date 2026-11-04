import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GetBagUseCase } from './application/use-cases/get-bag.use-case';
import { SetHeldItemUseCase } from './application/use-cases/set-held-item.use-case';
import { UseItemUseCase } from './application/use-cases/use-item.use-case';
import { ItemsRepository } from './domain/repositories/items.repository';
import { PrismaItemsRepository } from './infrastructure/repositories/prisma-items.repository';
import { BagController } from './presentation/controllers/bag.controller';

@Module({
	imports: [AuthModule],
	controllers: [BagController],
	providers: [
		GetBagUseCase,
		UseItemUseCase,
		SetHeldItemUseCase,
		PrismaItemsRepository,
		{ provide: ItemsRepository, useExisting: PrismaItemsRepository },
	],
})
export class ItemsModule {}
