import { Injectable, NotFoundException } from '@nestjs/common';
import { OnlineMatchEndReason } from '@prisma/client';
import { UsersRepository } from '../../domain/repositories/users.repository';

export const TRAINER_MATCH_HISTORY_LIMIT = 10;

export interface TrainerMatchHistoryEntry {
	id: string;
	result: 'VICTORY' | 'DEFEAT';
	endReason: OnlineMatchEndReason;
	opponent: { id: string; username: string } | null;
	experienceGained: number;
	turns: number;
	finishedAt: Date;
}

@Injectable()
export class GetTrainerMatchHistoryUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	async execute(userId: string): Promise<{ matches: TrainerMatchHistoryEntry[] }> {
		if (!(await this.usersRepository.findById(userId))) {
			throw new NotFoundException('Treinador não encontrado');
		}
		const matches = await this.usersRepository.findOnlineMatches(userId, TRAINER_MATCH_HISTORY_LIMIT);
		return {
			matches: matches.map((match) => {
				const won = match.winnerId === userId;
				return {
					id: match.id,
					result: won ? 'VICTORY' : 'DEFEAT',
					endReason: match.endReason,
					opponent: won ? match.loser : match.winner,
					experienceGained: won ? match.winnerExperience : match.loserExperience,
					turns: match.turns,
					finishedAt: match.finishedAt,
				};
			}),
		};
	}
}
