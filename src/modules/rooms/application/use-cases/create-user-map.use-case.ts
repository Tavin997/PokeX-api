import {
	Injectable,
	InternalServerErrorException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GenerateRoguelikeMapUseCase } from './generate-roguelike-map.use-case';
import { isRoguelikeMap, RoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

@Injectable()
export class CreateUserMapUseCase {
	constructor(
		private readonly userMapRepository: UserMapRepository,
		private readonly generateRoguelikeMapUseCase: GenerateRoguelikeMapUseCase,
	) {}

	async execute(userId: string): Promise<RoguelikeMap> {
		let progress = await this.userMapRepository.findByUserId(userId);
		if (!progress) {
			const generatedMap = this.generateRoguelikeMapUseCase.execute();
			const mapData = JSON.parse(JSON.stringify(generatedMap)) as Prisma.InputJsonValue;
			progress = await this.userMapRepository.createIfMissing(userId, mapData);
		}

		if (!isRoguelikeMap(progress.mapData)) {
			throw new InternalServerErrorException('O mapa salvo para esta campanha é inválido');
		}

		return progress.mapData;
	}
}
