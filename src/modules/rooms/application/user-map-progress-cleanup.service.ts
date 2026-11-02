import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { UserMapRepository } from '../domain/repositories/user-map.repository';

const CLEANUP_INTERVAL_MS = 60 * 1000;

@Injectable()
export class UserMapProgressCleanupService implements OnModuleInit, OnModuleDestroy {
	private readonly logger = new Logger(UserMapProgressCleanupService.name);
	private cleanupTimer: NodeJS.Timeout | undefined;

	constructor(private readonly userMapRepository: UserMapRepository) {}

	onModuleInit(): void {
		void this.cleanupExpiredMaps();
		this.cleanupTimer = setInterval(() => {
			void this.cleanupExpiredMaps();
		}, CLEANUP_INTERVAL_MS);
	}

	onModuleDestroy(): void {
		if (this.cleanupTimer) {
			clearInterval(this.cleanupTimer);
		}
	}

	private async cleanupExpiredMaps(): Promise<void> {
		try {
			await this.userMapRepository.finishExpired(new Date());
		} catch (error) {
			this.logger.error(
				'Falha ao encerrar campanhas expiradas',
				error instanceof Error ? error.stack : String(error),
			);
		}
	}
}
