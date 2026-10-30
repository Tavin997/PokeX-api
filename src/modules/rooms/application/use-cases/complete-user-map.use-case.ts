import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

@Injectable()
export class CompleteUserMapUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<void> {
		const result = await this.userMapRepository.finishCampaign(
			userId,
			'VICTORY',
			new Date(),
		);
		if (result === 'NOT_FOUND') {
			throw new NotFoundException('Não há campanha ativa para concluir');
		}
		if (result === 'NOT_COMPLETE') {
			throw new BadRequestException('Derrote o chefe final antes de concluir a campanha');
		}
	}
}
