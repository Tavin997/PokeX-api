import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { DEFAULT_NEWS_LIMIT, MAX_NEWS_LIMIT } from '../../domain/entities/game-update.entity';

export class NewsQueryDto {
	// `nextCursor` of the previous page.
	@IsOptional()
	@IsUUID()
	cursor?: string;

	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(MAX_NEWS_LIMIT)
	limit = DEFAULT_NEWS_LIMIT;
}
