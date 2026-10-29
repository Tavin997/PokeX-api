import { Injectable } from '@nestjs/common';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

export interface PendingCampaignResponse {
	hasPendingProgress: boolean;
}

@Injectable()
export class HasPendingCampaignUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<PendingCampaignResponse> {
		const progress = await this.userMapRepository.findByUserId(userId);
		return { hasPendingProgress: progress !== null };
	}
}
