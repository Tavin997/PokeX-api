import { Injectable, NotFoundException } from '@nestjs/common';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';
import { CampaignHistoryEntry, toCampaignHistoryEntry } from './get-user-campaign-history.use-case';

@Injectable()
export class AbandonUserMapUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<CampaignHistoryEntry> {
		const result = await this.userMapRepository.finishCampaign(
			userId,
			'ABANDONED',
			new Date(),
		);
		if (result.status !== 'FINISHED') {
			throw new NotFoundException('Não há campanha ativa para abandonar');
		}
		return toCampaignHistoryEntry(result.history);
	}
}
