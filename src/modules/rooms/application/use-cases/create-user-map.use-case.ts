import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GenerateRoguelikeMapUseCase } from './generate-roguelike-map.use-case';
import { RoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

const CAMPAIGN_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class CreateUserMapUseCase {
	constructor(
		private readonly userMapRepository: UserMapRepository,
		private readonly generateRoguelikeMapUseCase: GenerateRoguelikeMapUseCase,
	) {}

	async execute(userId: string): Promise<RoguelikeMap> {
		await this.userMapRepository.restorePartyHealth(userId);
		const party = await this.userMapRepository.findParty(userId);
		if (party.length === 0) {
			throw new BadRequestException('Monte uma party antes de iniciar uma campanha');
		}
		const map = this.generateRoguelikeMapUseCase.execute();
		const mapData = JSON.parse(JSON.stringify(map)) as Prisma.InputJsonValue;
		const partyData = JSON.parse(
			JSON.stringify(
				party.map(({
					id,
					pokemonId,
					inParty,
					partySlot,
					experience,
					level,
					currentHp,
					pokemon,
				}) => ({
					id,
					pokemonId,
					inParty,
					partySlot,
					experience,
					level,
					currentHp,
					pokemon,
				})),
			),
		) as Prisma.InputJsonValue;
		const startedAt = new Date();
		await this.userMapRepository.createFresh(
			userId,
			mapData,
			partyData,
			startedAt,
			new Date(startedAt.getTime() + CAMPAIGN_TTL_MS),
		);
		return map;
	}
}
