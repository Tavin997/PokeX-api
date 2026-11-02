import { Controller, Get, Param, Query } from '@nestjs/common';
import { GetRankedTrainerProfileUseCase } from '../../application/use-cases/get-ranked-trainer-profile.use-case';
import { GetTrainerMatchHistoryUseCase } from '../../application/use-cases/get-trainer-match-history.use-case';
import { GetTrainerRankingUseCase } from '../../application/use-cases/get-trainer-ranking.use-case';
import { TrainerRankingQueryDto } from '../dto/trainer-ranking.dto';

@Controller('ranking')
export class TrainerRankingController {
	constructor(
		private readonly getTrainerRankingUseCase: GetTrainerRankingUseCase,
		private readonly getRankedTrainerProfileUseCase: GetRankedTrainerProfileUseCase,
		private readonly getTrainerMatchHistoryUseCase: GetTrainerMatchHistoryUseCase,
	) {}

	@Get()
	getRanking(@Query() query: TrainerRankingQueryDto) {
		return this.getTrainerRankingUseCase.execute(query.page);
	}

	@Get(':userId')
	getTrainerProfile(@Param('userId') userId: string) {
		return this.getRankedTrainerProfileUseCase.execute(userId);
	}

	@Get(':userId/matches')
	getTrainerMatches(@Param('userId') userId: string) {
		return this.getTrainerMatchHistoryUseCase.execute(userId);
	}
}
