import { Controller, Get, Query } from '@nestjs/common';
import { ListGameUpdatesUseCase } from '../../application/use-cases/list-game-updates.use-case';
import { NewsQueryDto } from '../dto/news-query.dto';

// Public: the version notes have nothing private.
@Controller('news')
export class NewsController {
	constructor(private readonly listGameUpdatesUseCase: ListGameUpdatesUseCase) {}

	@Get()
	list(@Query() query: NewsQueryDto) {
		return this.listGameUpdatesUseCase.execute(query.limit, query.cursor);
	}
}
