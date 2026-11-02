import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

@Injectable()
export class DefeatUserMapUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<void> {
		const result = await this.userMapRepository.finishCampaign(
			userId,
			'DEFEAT',
			new Date(),
		);
		if (result === 'NOT_FOUND') {
			throw new NotFoundException('Não há campanha ativa para concluir como derrota');
		}
		if (result === 'NOT_DEFEATED') {
			throw new BadRequestException('A party ainda possui Pokémon em condições de lutar');
		}
	}
}