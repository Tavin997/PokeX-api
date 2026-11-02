import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GenerateRoguelikeMapUseCase } from './generate-roguelike-map.use-case';
import { findGym } from '../../domain/entities/gym.entity';
import { RoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

const CAMPAIGN_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class CreateUserMapUseCase {
	constructor(
		private readonly userMapRepository: UserMapRepository,
		private readonly generateRoguelikeMapUseCase: GenerateRoguelikeMapUseCase,
	) {}

	// A gym unlocks once the previous gym's badge was earned.
	async execute(userId: string, gymNumber = 1): Promise<RoguelikeMap> {
		const gym = findGym(gymNumber);
		if (!gym) {
			throw new BadRequestException('Ginásio inválido');
		}
		const previousGym = findGym(gym.number - 1);
		if (previousGym) {
			const badges = await this.userMapRepository.findBadges(userId);
			if (!badges.some(({ gym: badgeGym }) => badgeGym === previousGym.number)) {
				throw new BadRequestException(
					`Vença o ginásio de ${previousGym.leader} antes de desafiar ${gym.leader}`,
				);
			}
		}

		await this.userMapRepository.restorePartyHealth(userId);
		const party = await this.userMapRepository.findParty(userId);
		if (party.length === 0) {
			throw new BadRequestException('Monte uma party antes de iniciar uma campanha');
		}
		const map = this.generateRoguelikeMapUseCase.execute(gym);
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
