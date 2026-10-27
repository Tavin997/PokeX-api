import { Injectable } from '@nestjs/common';
import { Prisma, UserMapProgress } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

@Injectable()
export class PrismaUserMapRepository implements UserMapRepository {
	constructor(private readonly prisma: PrismaService) {}

	findByUserId(userId: string): Promise<UserMapProgress | null> {
		return this.prisma.userMapProgress.findUnique({ where: { userId } });
	}

	createIfMissing(userId: string, map: Prisma.InputJsonValue): Promise<UserMapProgress> {
		return this.prisma.userMapProgress.upsert({
			where: { userId },
			create: { userId, mapData: map },
			update: {},
		});
	}

	async startProgress(userId: string, nodeId: string): Promise<boolean> {
		const result = await this.prisma.userMapProgress.updateMany({
			where: { userId, currentNodeId: null },
			data: { currentNodeId: nodeId, visitedNodeIds: [nodeId] },
		});
		return result.count > 0;
	}

	async advanceProgress(
		userId: string,
		expectedCurrentNodeId: string,
		nodeId: string,
		visitedNodeIds: string[],
		encounterPokemonId: number | null,
	): Promise<boolean> {
		const result = await this.prisma.userMapProgress.updateMany({
			where: { userId, currentNodeId: expectedCurrentNodeId },
			data: {
				currentNodeId: nodeId,
				visitedNodeIds,
				activeEncounterPokemonId: encounterPokemonId,
			},
		});
		return result.count > 0;
	}
}
