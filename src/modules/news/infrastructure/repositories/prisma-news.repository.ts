import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { GameUpdate, readGameUpdateChanges } from '../../domain/entities/game-update.entity';
import { NewsRepository } from '../../domain/repositories/news.repository';

@Injectable()
export class PrismaNewsRepository implements NewsRepository {
	constructor(private readonly prisma: PrismaService) {}

	async findUpdates(take: number, cursor?: string): Promise<GameUpdate[]> {
		const updates = await this.prisma.gameUpdate.findMany({
			orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
			take,
			...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
			select: { id: true, version: true, title: true, summary: true, changes: true, publishedAt: true },
		});
		return updates.map((update) => ({ ...update, changes: readGameUpdateChanges(update.changes) }));
	}
}
