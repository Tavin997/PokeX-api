import { Injectable } from '@nestjs/common';
import { CampaignResult, Prisma } from '@prisma/client';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

export interface CampaignHistoryEntry {
	id: string;
	mapId: string;
	gym: number;
	result: CampaignResult;
	party: Prisma.JsonValue;
	startedAt: Date;
	finishedAt: Date;
}

@Injectable()
export class GetUserCampaignHistoryUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<CampaignHistoryEntry[]> {
		const history = await this.userMapRepository.findHistory(userId);
		return history.map(({ id, mapId, gym, result, partyData, startedAt, finishedAt }) => ({
			id,
			mapId,
			gym,
			result,
			party: partyData,
			startedAt,
			finishedAt,
		}));
	}
}
