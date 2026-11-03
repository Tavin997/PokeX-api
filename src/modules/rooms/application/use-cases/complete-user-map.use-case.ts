import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';
import { CampaignHistoryEntry, toCampaignHistoryEntry } from './get-user-campaign-history.use-case';

@Injectable()
export class CompleteUserMapUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<CampaignHistoryEntry> {
		const result = await this.userMapRepository.finishCampaign(
			userId,
			'VICTORY',
			new Date(),
		);
		if (result.status === 'NOT_COMPLETE') {
			throw new BadRequestException('Derrote o chefe final antes de concluir a campanha');
		}
		if (result.status !== 'FINISHED') {
			throw new NotFoundException('Não há campanha ativa para concluir');
		}
		return toCampaignHistoryEntry(result.history);
	}
}
