import { Test } from '@nestjs/testing';
import { HasPendingCampaignUseCase } from '../src/modules/rooms/application/use-cases/has-pending-campaign.use-case';
import { UserMapRepository } from '../src/modules/rooms/domain/repositories/user-map.repository';

describe('HasPendingCampaignUseCase', () => {
	it.each([
		[{ id: 'active-campaign' }, true],
		[null, false],
	])('returns pending status for the authenticated user', async (progress, expected) => {
		const findByUserId = jest.fn().mockResolvedValue(progress);
		const moduleRef = await Test.createTestingModule({
			providers: [
				HasPendingCampaignUseCase,
				{ provide: UserMapRepository, useValue: { findByUserId } },
			],
		}).compile();

		await expect(
			moduleRef.get(HasPendingCampaignUseCase).execute('user-1'),
		).resolves.toEqual({ hasPendingProgress: expected });
		expect(findByUserId).toHaveBeenCalledWith('user-1');
		await moduleRef.close();
	});
});
