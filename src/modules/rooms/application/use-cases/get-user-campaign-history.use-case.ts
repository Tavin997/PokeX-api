import { Injectable } from '@nestjs/common';
import { CampaignHistory, CampaignResult, Prisma } from '@prisma/client';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

export interface CampaignHistoryEntry {
	id: string;
	mapId: string;
	gym: number;
	result: CampaignResult;
	party: Prisma.JsonValue;
	// CampaignSummary; null for campaigns finished before summaries existed.
	summary: Prisma.JsonValue | null;
	startedAt: Date;
	finishedAt: Date;
}

export function toCampaignHistoryEntry({
	id,
	mapId,
	gym,
	result,
	partyData,
	summary,
	startedAt,
	finishedAt,
}: CampaignHistory): CampaignHistoryEntry {
	return { id, mapId, gym, result, party: partyData, summary, startedAt, finishedAt };
}

@Injectable()
export class GetUserCampaignHistoryUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<CampaignHistoryEntry[]> {
		const history = await this.userMapRepository.findHistory(userId);
		return history.map(toCampaignHistoryEntry);
	}
}
