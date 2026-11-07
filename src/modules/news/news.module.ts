import { Module } from '@nestjs/common';
import { ListGameUpdatesUseCase } from './application/use-cases/list-game-updates.use-case';
import { NewsRepository } from './domain/repositories/news.repository';
import { PrismaNewsRepository } from './infrastructure/repositories/prisma-news.repository';
import { NewsController } from './presentation/controllers/news.controller';

@Module({
	controllers: [NewsController],
	providers: [
		ListGameUpdatesUseCase,
		PrismaNewsRepository,
		{ provide: NewsRepository, useExisting: PrismaNewsRepository },
	],
})
export class NewsModule {}
