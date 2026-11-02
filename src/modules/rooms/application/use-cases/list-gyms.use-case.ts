import { Injectable } from '@nestjs/common';
import { GYMS, minimumBattles } from '../../domain/entities/gym.entity';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

export interface GymStatus {
	number: number;
	leader: string;
	city: string;
	type: string;
	badge: string;
	minimumBattles: number;
	unlocked: boolean;
	completed: boolean;
	badgeEarnedAt: Date | null;
}

@Injectable()
export class ListGymsUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<{ gyms: GymStatus[] }> {
		const badges = await this.userMapRepository.findBadges(userId);
		const earnedAt = new Map(badges.map(({ gym, earnedAt: date }) => [gym, date]));
		return {
			gyms: GYMS.map((gym) => ({
				...gym,
				minimumBattles: minimumBattles(gym),
				unlocked: gym.number === 1 || earnedAt.has(gym.number - 1),
				completed: earnedAt.has(gym.number),
				badgeEarnedAt: earnedAt.get(gym.number) ?? null,
			})),
		};
	}
}
