import { Injectable } from '@nestjs/common';
import { UsersRepository } from '../../domain/repositories/users.repository';

export const TRAINER_RANKING_PAGE_SIZE = 10;
export const TRAINER_RANKING_MAX_PAGES = 5;

@Injectable()
export class GetTrainerRankingUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(page: number) {
		const result = await this.usersRepository.findTrainerRanking(
			page,
			TRAINER_RANKING_PAGE_SIZE,
		);
		const totalPages = Math.min(
			Math.ceil(result.total / TRAINER_RANKING_PAGE_SIZE),
			TRAINER_RANKING_MAX_PAGES,
		);

		return {
			page,
			pageSize: TRAINER_RANKING_PAGE_SIZE,
			total: result.total,
			totalPages,
			trainers: result.trainers.map((trainer, index) => ({
				position: (page - 1) * TRAINER_RANKING_PAGE_SIZE + index + 1,
				...trainer,
			})),
		};
	}
}
