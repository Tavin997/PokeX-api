import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';
import { CampaignHistoryEntry, toCampaignHistoryEntry } from './get-user-campaign-history.use-case';

@Injectable()
export class DefeatUserMapUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<CampaignHistoryEntry> {
		const result = await this.userMapRepository.finishCampaign(
			userId,
			'DEFEAT',
			new Date(),
		);
		if (result.status === 'NOT_DEFEATED') {
			throw new BadRequestException('A party ainda possui Pokémon em condições de lutar');
		}
		if (result.status !== 'FINISHED') {
			throw new NotFoundException('Não há campanha ativa para concluir como derrota');
		}
		return toCampaignHistoryEntry(result.history);
	}
}