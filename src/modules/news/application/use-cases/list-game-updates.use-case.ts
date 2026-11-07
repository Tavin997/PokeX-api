import { Injectable } from '@nestjs/common';
import { GameUpdate } from '../../domain/entities/game-update.entity';
import { NewsRepository } from '../../domain/repositories/news.repository';

export interface GameUpdatesPage {
	updates: GameUpdate[];
	// Send it as `cursor` to get the next updates; null when there are no more.
	nextCursor: string | null;
}

@Injectable()
export class ListGameUpdatesUseCase {
	constructor(private readonly newsRepository: NewsRepository) {}

	async execute(limit: number, cursor?: string): Promise<GameUpdatesPage> {
		// One more than asked tells whether another page exists.
		const updates = await this.newsRepository.findUpdates(limit + 1, cursor);
		const page = updates.slice(0, limit);
		return {
			updates: page,
			nextCursor: updates.length > limit ? page[page.length - 1].id : null,
		};
	}
}
