import { Injectable } from '@nestjs/common';
import { Prisma, UserMapProgress } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { calculateMaxHp } from '../../../users/domain/entities/pokemon-health';
import {
	PokemonHealth,
	UserPokemonWithPokemon,
} from '../../../users/domain/repositories/users.repository';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

@Injectable()
export class PrismaUserMapRepository implements UserMapRepository {
	constructor(private readonly prisma: PrismaService) {}

	findByUserId(userId: string): Promise<UserMapProgress | null> {
		return this.prisma.userMapProgress.findUnique({ where: { userId } });
	}

	createIfMissing(userId: string, map: Prisma.InputJsonValue): Promise<UserMapProgress> {
		return this.prisma.userMapProgress.upsert({
			where: { userId },
			create: { userId, mapData: map },
			update: {},
		});
	}

	async startProgress(userId: string, nodeId: string): Promise<boolean> {
		const result = await this.prisma.userMapProgress.updateMany({
			where: { userId, currentNodeId: null },
			data: { currentNodeId: nodeId, visitedNodeIds: [nodeId] },
		});
		return result.count > 0;
	}

	async advanceProgress(
		userId: string,
		expectedCurrentNodeId: string,
		nodeId: string,
		visitedNodeIds: string[],
		encounterPokemonId: number | null,
		healParty: boolean,
	): Promise<boolean> {
		return this.prisma.$transaction(async (transaction) => {
			const result = await transaction.userMapProgress.updateMany({
				where: { userId, currentNodeId: expectedCurrentNodeId },
				data: {
					currentNodeId: nodeId,
					visitedNodeIds,
					activeEncounterPokemonId: encounterPokemonId,
					activeBattleData: Prisma.DbNull,
				},
			});
			if (result.count === 0) {
				return false;
			}
			if (healParty) {
				const party = await transaction.userPokemon.findMany({
					where: { userId, inParty: true },
					include: { pokemon: { select: { stats: true } } },
				});
				for (const pokemon of party) {
					await transaction.userPokemon.update({
						where: { id: pokemon.id },
						data: {
							currentHp: calculateMaxHp(pokemon.pokemon.stats, pokemon.level),
						},
					});
				}
			}
			return true;
		});
	}

	findPartyPokemon(userId: string, userPokemonId: string): Promise<PokemonHealth | null> {
		return this.prisma.userPokemon.findFirst({
			where: { userId, id: userPokemonId, inParty: true },
			include: { pokemon: true },
		});
	}

	findParty(userId: string): Promise<UserPokemonWithPokemon[]> {
		return this.prisma.userPokemon.findMany({
			where: { userId, inParty: true },
			include: { pokemon: true },
			orderBy: { partySlot: 'asc' },
		});
	}

	async startBattle(
		userId: string,
		battleState: Prisma.InputJsonValue,
		playerPokemonId: string,
		playerCurrentHp: number,
	): Promise<boolean> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			const player = await transaction.userPokemon.updateMany({
				where: { id: playerPokemonId, userId, inParty: true },
				data: { currentHp: playerCurrentHp },
			});
			if (player.count !== 1) {
				return false;
			}
			const progress = await transaction.userMapProgress.updateMany({
				where: {
					userId,
					activeEncounterPokemonId: { not: null },
					activeBattleData: { equals: Prisma.DbNull },
				},
				data: { activeBattleData: battleState },
			});
			return progress.count === 1;
		});
	}

	async updateBattle(
		userId: string,
		expectedTurn: number,
		battleState: Prisma.InputJsonValue | null,
		pokemonId: string,
		currentHp: number,
	): Promise<boolean> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			await transaction.$queryRaw`
				SELECT id FROM user_map_progress WHERE user_id = ${userId} FOR UPDATE
			`;
			const progress = await transaction.userMapProgress.findUnique({ where: { userId } });
			if (!progress || !this.hasExpectedTurn(progress.activeBattleData, expectedTurn)) {
				return false;
			}

			const player = await transaction.userPokemon.updateMany({
				where: { id: pokemonId, userId, inParty: true },
				data: { currentHp },
			});
			if (player.count !== 1) {
				return false;
			}
			await transaction.userMapProgress.update({
				where: { userId },
				data: {
					activeBattleData: battleState ?? Prisma.DbNull,
					...(battleState === null
						? { activeEncounterPokemonId: null }
						: {}),
				},
			});
			return true;
		});
	}

	private hasExpectedTurn(value: Prisma.JsonValue | null, expectedTurn: number): boolean {
		return (
			typeof value === 'object' &&
			value !== null &&
			!Array.isArray(value) &&
			'turn' in value &&
			value.turn === expectedTurn
		);
	}
}
