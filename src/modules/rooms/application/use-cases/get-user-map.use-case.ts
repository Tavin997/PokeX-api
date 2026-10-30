import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { isRoguelikeMap, RoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

@Injectable()
export class GetUserMapUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<RoguelikeMap> {
		const progress = await this.userMapRepository.findByUserId(userId);
		if (!progress) {
			throw new NotFoundException('A campanha ainda não foi iniciada');
		}
		if (!isRoguelikeMap(progress.mapData)) {
			throw new InternalServerErrorException('O mapa salvo para esta campanha é inválido');
		}

		return progress.mapData;
	}
}
