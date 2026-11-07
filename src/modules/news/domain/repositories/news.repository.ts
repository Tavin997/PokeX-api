import { GameUpdate } from '../entities/game-update.entity';

export abstract class NewsRepository {
	// Up to `take` updates, newest first, after the one with id `cursor` (from the start without it).
	// An unknown cursor gives an empty list.
	abstract findUpdates(take: number, cursor?: string): Promise<GameUpdate[]>;
}
