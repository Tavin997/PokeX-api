import { Injectable } from '@nestjs/common';
import { CampaignHistory, CampaignResult, PokemonCondition, Prisma, UserMapProgress } from '@prisma/client';
import {
	readBaseStats,
	readStatPoints,
	trainerPokemonStats,
} from '../../../battles/domain/battle-stats';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { calculateMaxHp, isAbleToBattle } from '../../../users/domain/entities/pokemon-health';
import { calculateLevelFromExperience } from '../../../users/domain/entities/pokemon-experience';
import { CAMPAIGN_VICTORY_COINS } from '../../domain/entities/match-rewards';
import { getMapGym, isRoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import {
	addCampaignExperience,
	CampaignSummary,
	readCampaignExperience,
	readStartingParty,
} from '../../domain/entities/campaign-summary.entity';
import {
	BattleCaptureResolution,
	CampaignEvolutionResult,
	CampaignFinishResult,
	CampaignPartyPokemon,
	BattleExperienceAward,
	UserMapRepository,
} from '../../domain/repositories/user-map.repository';

class CampaignUpdateRejectedError extends Error {}

const campaignPartyInclude = { pokemon: true, campaignForm: true } as const;

function toCampaignPartyPokemon({
	campaignForm,
	pokemon,
	...member
}: Prisma.UserPokemonGetPayload<{ include: typeof campaignPartyInclude }>): CampaignPartyPokemon {
	return {
		...member,
		pokemon: campaignForm ?? pokemon,
		basePokemon: pokemon,
		battleStats: trainerPokemonStats(member, pokemon.stats, campaignForm?.stats),
	};
}

@Injectable()
export class PrismaUserMapRepository implements UserMapRepository {
	constructor(private readonly prisma: PrismaService) {}

	findByUserId(userId: string): Promise<UserMapProgress | null> {
		return this.prisma.userMapProgress.findFirst({
			where: { userId, expiresAt: { gt: new Date() } },
		});
	}

	createFresh(
		userId: string,
		map: Prisma.InputJsonValue,
		party: Prisma.InputJsonValue,
		startedAt: Date,
		expiresAt: Date,
	): Promise<UserMapProgress> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			const existing = await transaction.userMapProgress.findUnique({ where: { userId } });
			if (existing && existing.expiresAt > new Date()) {
				await this.recordHistory(transaction, userId, existing, 'ABANDONED', startedAt);
			} else if (existing) {
				await this.recordHistory(transaction, userId, existing, 'EXPIRED', existing.expiresAt);
			}

			return transaction.userMapProgress.upsert({
				where: { userId },
				create: { userId, mapData: map, partyData: party, createdAt: startedAt, expiresAt },
				update: {
					mapData: map,
					partyData: party,
					createdAt: startedAt,
					expiresAt,
					currentNodeId: null,
					visitedNodeIds: [],
					activeEncounterPokemonId: null,
					pendingCapturePokemonId: null,
					pendingCaptureLevel: null,
					activeBattleData: Prisma.DbNull,
				},
			});
		});
	}

	async finishCampaign(
		userId: string,
		result: CampaignResult,
		finishedAt: Date,
	): Promise<CampaignFinishResult> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			await transaction.$queryRaw`SELECT id FROM user_map_progress WHERE user_id = ${userId} FOR UPDATE`;
			const progress = await transaction.userMapProgress.findUnique({ where: { userId } });
			if (!progress || progress.expiresAt <= new Date()) {
				return { status: 'NOT_FOUND' };
			}
			if (!isRoguelikeMap(progress.mapData)) {
				throw new Error('O mapa salvo para esta campanha é inválido');
			}
			const map = progress.mapData;
			const bossNode = map.floors
				.flatMap(({ nodes }) => nodes)
				.find(({ id }) => id === map.bossNodeId);
			if (
				result === 'VICTORY' &&
				(!bossNode ||
					bossNode.type !== 'BOSS' ||
					progress.currentNodeId !== map.bossNodeId ||
					progress.activeEncounterPokemonId !== null ||
					progress.activeBattleData !== null)
			) {
				return { status: 'NOT_COMPLETE' };
			}
			if (result === 'DEFEAT') {
				const party = await transaction.userPokemon.findMany({
					where: { userId, inParty: true },
					select: { currentHp: true },
				});
				if (party.some(isAbleToBattle)) {
					return { status: 'NOT_DEFEATED' };
				}
			}

			const history = await this.recordHistory(transaction, userId, progress, result, finishedAt);
			if (result === 'VICTORY') {
				await transaction.user.update({
					where: { id: userId },
					data: { coins: { increment: CAMPAIGN_VICTORY_COINS } },
				});
				const gym = this.getStoredGym(progress.mapData);
				await transaction.gymBadge.upsert({
					where: { userId_gym: { userId, gym } },
					create: { userId, gym },
					update: {},
				});
			}
			await this.healParty(transaction, userId);
			await transaction.userMapProgress.delete({ where: { userId } });
			return { status: 'FINISHED', history };
		});
	}

	findBadges(userId: string): Promise<Array<{ gym: number; earnedAt: Date }>> {
		return this.prisma.gymBadge.findMany({
			where: { userId },
			select: { gym: true, earnedAt: true },
			orderBy: { gym: 'asc' },
		});
	}

	findHistory(userId: string): Promise<CampaignHistory[]> {
		return this.prisma.campaignHistory.findMany({
			where: { userId },
			orderBy: { finishedAt: 'desc' },
		});
	}

	async restorePartyHealth(userId: string): Promise<void> {
		await this.prisma.$transaction((transaction) => this.healParty(transaction, userId));
	}

	async finishExpired(now: Date): Promise<number> {
		const expired = await this.prisma.userMapProgress.findMany({
			where: { expiresAt: { lte: now } },
			select: { userId: true },
		});
		let finished = 0;
		for (const { userId } of expired) {
			const wasFinished = await this.prisma.$transaction(async (transaction) => {
				await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
				await transaction.$queryRaw`SELECT id FROM user_map_progress WHERE user_id = ${userId} FOR UPDATE`;
				const progress = await transaction.userMapProgress.findUnique({ where: { userId } });
				if (!progress || progress.expiresAt > now) {
					return false;
				}
				await this.recordHistory(transaction, userId, progress, 'EXPIRED', progress.expiresAt);
				await this.healParty(transaction, userId);
				await transaction.userMapProgress.delete({ where: { userId } });
				return true;
			});
			if (wasFinished) {
				finished += 1;
			}
		}
		return finished;
	}

	async startProgress(userId: string, nodeId: string): Promise<boolean> {
		const result = await this.prisma.userMapProgress.updateMany({
			where: { userId, currentNodeId: null, expiresAt: { gt: new Date() } },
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
				where: {
					userId,
					currentNodeId: expectedCurrentNodeId,
					expiresAt: { gt: new Date() },
				},
				data: {
					currentNodeId: nodeId,
					visitedNodeIds,
					activeEncounterPokemonId: encounterPokemonId,
					pendingCapturePokemonId: null,
					pendingCaptureLevel: null,
					activeBattleData: Prisma.DbNull,
				},
			});
			if (result.count === 0) {
				return false;
			}
			if (encounterPokemonId !== null) {
				await transaction.pokedexEntry.upsert({
					where: { userId_pokemonId: { userId, pokemonId: encounterPokemonId } },
					create: { userId, pokemonId: encounterPokemonId, seen: true, caught: false },
					update: { seen: true },
				});
			}
			if (healParty) {
				const party = await transaction.userPokemon.findMany({
					where: { userId, inParty: true },
					include: {
						pokemon: { select: { stats: true } },
						campaignForm: { select: { stats: true } },
					},
				});
				for (const pokemon of party) {
					await transaction.userPokemon.update({
						where: { id: pokemon.id },
						data: {
							currentHp: trainerPokemonStats(pokemon, pokemon.pokemon.stats, pokemon.campaignForm?.stats).hp,
							campaignStatus: null,
							campaignSleepTurns: null,
						},
					});
				}
			}
			return true;
		});
	}

	async findPartyPokemon(userId: string, userPokemonId: string): Promise<CampaignPartyPokemon | null> {
		const pokemon = await this.prisma.userPokemon.findFirst({
			where: { userId, id: userPokemonId, inParty: true },
			include: campaignPartyInclude,
		});
		return pokemon ? toCampaignPartyPokemon(pokemon) : null;
	}

	async findParty(userId: string): Promise<CampaignPartyPokemon[]> {
		const party = await this.prisma.userPokemon.findMany({
			where: { userId, inParty: true },
			include: campaignPartyInclude,
			orderBy: { partySlot: 'asc' },
		});
		return party.map(toCampaignPartyPokemon);
	}

	async startBattle(
		userId: string,
		battleState: Prisma.InputJsonValue,
		playerPokemonId: string,
		playerCurrentHp: number,
	): Promise<boolean> {
		try {
			return await this.prisma.$transaction(async (transaction) => {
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
						expiresAt: { gt: new Date() },
					},
					data: { activeBattleData: battleState },
				});
				if (progress.count !== 1) {
					throw new CampaignUpdateRejectedError();
				}
				return true;
			});
		} catch (error) {
			if (error instanceof CampaignUpdateRejectedError) {
				return false;
			}
			throw error;
		}
	}

	async updateBattle(
		userId: string,
		expectedTurn: number,
		battleState: Prisma.InputJsonValue | null,
		pokemonId: string,
		currentHp: number,
		experienceAwards: BattleExperienceAward[] = [],
		pendingCapture?: { pokemonId: number; level: number } | null,
		coinsAwarded = 0,
		playerCondition?: { status: PokemonCondition | null; sleepTurns: number | null },
	): Promise<boolean> {
		if (experienceAwards.length > 0 && battleState !== null) {
			throw new Error('A recompensa de experiência só pode ser aplicada ao finalizar a batalha');
		}
		if (pendingCapture && battleState !== null) {
			throw new Error('A captura só pode ficar disponível após finalizar a batalha');
		}
		if (!Number.isInteger(coinsAwarded) || coinsAwarded < 0 || (coinsAwarded > 0 && battleState !== null)) {
			throw new Error('As moedas da batalha só podem ser concedidas ao finalizá-la');
		}

		try {
			return await this.prisma.$transaction(async (transaction) => {
				await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
				await transaction.$queryRaw`
					SELECT id FROM user_map_progress WHERE user_id = ${userId} FOR UPDATE
				`;
				const progress = await transaction.userMapProgress.findUnique({ where: { userId } });
				if (
					!progress ||
					progress.expiresAt <= new Date() ||
					!this.hasExpectedTurn(progress.activeBattleData, expectedTurn)
				) {
					return false;
				}

				const player = await transaction.userPokemon.updateMany({
					where: { id: pokemonId, userId, inParty: true },
					data: {
						currentHp,
						...(playerCondition
							? { campaignStatus: playerCondition.status, campaignSleepTurns: playerCondition.sleepTurns }
							: {}),
					},
				});
				if (player.count !== 1) {
					return false;
				}
				// Only a won battle awards coins, so they also count the victory for the campaign summary.
				const wonBattle = coinsAwarded > 0;
				const updated = await transaction.userMapProgress.updateMany({
					where: { userId, expiresAt: { gt: new Date() } },
					data: {
						activeBattleData: battleState ?? Prisma.DbNull,
						...(battleState === null
							? {
								activeEncounterPokemonId: null,
								pendingCapturePokemonId: pendingCapture?.pokemonId ?? null,
								pendingCaptureLevel: pendingCapture?.level ?? null,
							}
							: {}),
						...(wonBattle
							? {
								coinsEarned: { increment: coinsAwarded },
								battlesWon: { increment: 1 },
							}
							: {}),
						...(experienceAwards.length > 0
							? { experienceData: addCampaignExperience(progress.experienceData, experienceAwards) }
							: {}),
					},
				});
				if (updated.count !== 1) {
					throw new CampaignUpdateRejectedError();
				}
				if (coinsAwarded > 0) {
					await transaction.user.update({
						where: { id: userId },
						data: { coins: { increment: coinsAwarded } },
					});
				}

				const awardedPokemonIds = new Set<string>();
				for (const award of experienceAwards) {
					if (
						!Number.isInteger(award.experience) ||
						award.experience < 0 ||
						awardedPokemonIds.has(award.userPokemonId)
					) {
						throw new Error('A recompensa de experiência da batalha é inválida');
					}
					awardedPokemonIds.add(award.userPokemonId);

					const pokemon = await transaction.userPokemon.findFirst({
						where: {
							id: award.userPokemonId,
							userId,
							inParty: true,
						},
						include: {
							pokemon: { select: { stats: true } },
							campaignForm: { select: { stats: true } },
						},
					});
					if (!pokemon) {
						throw new Error('Um Pokémon participante da batalha não pertence à party do usuário');
					}

					// An evolved Pokémon keeps the base level, so its form decides the HP gain.
					const experience = pokemon.experience + award.experience;
					const level = calculateLevelFromExperience(experience);
					// The points of the levels already reached are fixed; the new levels bring points to choose.
					const statPoints = readStatPoints(pokemon.statPoints, readBaseStats(pokemon.pokemon.stats), pokemon.level);
					const oldMaxHp = trainerPokemonStats(pokemon, pokemon.pokemon.stats, pokemon.campaignForm?.stats).hp;
					const newMaxHp = trainerPokemonStats(
						{ level, statPoints },
						pokemon.pokemon.stats,
						pokemon.campaignForm?.stats,
					).hp;
					const currentPokemonHp = pokemon.currentHp ?? oldMaxHp;
					await transaction.userPokemon.update({
						where: { id: pokemon.id },
						data: {
							experience,
							level,
							...(level > pokemon.level ? { statPoints } : {}),
							currentHp: Math.min(
								newMaxHp,
								Math.max(0, currentPokemonHp + newMaxHp - oldMaxHp),
							),
						},
					});
				}
				return true;
			});
		} catch (error) {
			if (error instanceof CampaignUpdateRejectedError) {
				return false;
			}
			throw error;
		}
	}

	async evolveBattlePokemon(
		userId: string,
		expectedTurn: number,
		battleState: Prisma.InputJsonValue,
		userPokemonId: string,
		expectedFormId: number | null,
		formPokemonId: number,
		currentHp: number,
	): Promise<CampaignEvolutionResult> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			await transaction.$queryRaw`
				SELECT id FROM user_map_progress WHERE user_id = ${userId} FOR UPDATE
			`;
			const progress = await transaction.userMapProgress.findUnique({ where: { userId } });
			if (
				!progress ||
				progress.expiresAt <= new Date() ||
				!this.hasExpectedTurn(progress.activeBattleData, expectedTurn)
			) {
				return 'CONFLICT';
			}
			const ownsEvolution = await transaction.userPokemon.findFirst({
				where: { userId, pokemonId: formPokemonId },
				select: { id: true },
			});
			if (!ownsEvolution) {
				return 'NOT_OWNED';
			}

			const evolved = await transaction.userPokemon.updateMany({
				where: { id: userPokemonId, userId, inParty: true, campaignFormId: expectedFormId },
				data: { campaignFormId: formPokemonId, currentHp },
			});
			if (evolved.count !== 1) {
				return 'CONFLICT';
			}
			await transaction.userMapProgress.update({
				where: { userId },
				data: { activeBattleData: battleState },
			});
			return 'EVOLVED';
		});
	}

	async resolvePendingCapture(
		userId: string,
		captureSucceeded: boolean,
		expectedPokemonId: number,
	): Promise<BattleCaptureResolution> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			await transaction.$queryRaw`
				SELECT id FROM user_map_progress WHERE user_id = ${userId} FOR UPDATE
			`;
			const progress = await transaction.userMapProgress.findUnique({ where: { userId } });
			if (
				!progress ||
				progress.expiresAt <= new Date() ||
				progress.pendingCapturePokemonId !== expectedPokemonId
			) {
				return { status: 'NOT_AVAILABLE' };
			}
			if (
				progress.pendingCaptureLevel === null ||
				progress.activeBattleData !== null ||
				progress.activeEncounterPokemonId !== null
			) {
				throw new Error('O estado salvo da captura após batalha é inválido');
			}

			const resolved = await transaction.userMapProgress.updateMany({
				where: {
					userId,
					pendingCapturePokemonId: progress.pendingCapturePokemonId,
					pendingCaptureLevel: progress.pendingCaptureLevel,
					activeBattleData: { equals: Prisma.DbNull },
					activeEncounterPokemonId: null,
					expiresAt: { gt: new Date() },
				},
				data: {
					pendingCapturePokemonId: null,
					pendingCaptureLevel: null,
				},
			});
			if (resolved.count !== 1) {
				return { status: 'NOT_AVAILABLE' };
			}

			const pokemonId = progress.pendingCapturePokemonId;
			await transaction.pokedexEntry.upsert({
				where: { userId_pokemonId: { userId, pokemonId } },
				create: { userId, pokemonId, seen: true, caught: captureSucceeded },
				update: captureSucceeded
					? { seen: true, caught: true }
					: { seen: true },
			});
			if (!captureSucceeded) {
				return { status: 'FAILED' };
			}

			// Trainers may hold several Pokémon of one species: a capture always adds a new one.
			const sameSpecies = await transaction.userPokemon.findFirst({
				where: { userId, pokemonId },
				select: { id: true },
			});

			const species = await transaction.pokemon.findUniqueOrThrow({
				where: { id: pokemonId },
				select: { stats: true },
			});
			const level = Math.min(progress.pendingCaptureLevel, 100);
			const pokemon = await transaction.userPokemon.create({
				data: {
					userId,
					pokemonId,
					inParty: false,
					experience: level === 1 ? 0 : level ** 3,
					level,
					currentHp: calculateMaxHp(species.stats, level),
				},
			});
			await transaction.userMapProgress.update({
				where: { userId },
				data: { capturedPokemonIds: { push: pokemon.id } },
			});
			return { status: 'CAPTURED', pokemon, alreadyOwned: sameSpecies !== null };
		});
	}

	private async recordHistory(
		transaction: Prisma.TransactionClient,
		userId: string,
		progress: UserMapProgress,
		result: CampaignResult,
		finishedAt: Date,
	): Promise<CampaignHistory> {
		const summary = await this.buildSummary(transaction, progress, result);
		return transaction.campaignHistory.create({
			data: {
				userId,
				mapId: this.getMapId(progress.mapData),
				gym: this.getStoredGym(progress.mapData),
				result,
				partyData: this.toInputJson(progress.partyData),
				summary: JSON.parse(JSON.stringify(summary)) as Prisma.InputJsonValue,
				startedAt: progress.createdAt,
				finishedAt,
			},
		});
	}

	// Must run before the party is healed: levels are read from the Pokémon as the campaign left them.
	private async buildSummary(
		transaction: Prisma.TransactionClient,
		progress: UserMapProgress,
		result: CampaignResult,
	): Promise<CampaignSummary> {
		const startingParty = readStartingParty(progress.partyData);
		const capturedIds = progress.capturedPokemonIds ?? [];
		const ids = [...startingParty.map(({ id }) => id), ...capturedIds];
		const pokemon = ids.length > 0
			? await transaction.userPokemon.findMany({
				where: { id: { in: ids } },
				include: { pokemon: { select: { name: true, frontSpriteUrl: true } } },
			})
			: [];
		const byId = new Map(pokemon.map((entry) => [entry.id, entry]));
		const experience = readCampaignExperience(progress.experienceData);
		const victory = result === 'VICTORY';

		return {
			coins: (progress.coinsEarned ?? 0) + (victory ? CAMPAIGN_VICTORY_COINS : 0),
			battlesWon: progress.battlesWon ?? 0,
			badge: victory && isRoguelikeMap(progress.mapData) ? getMapGym(progress.mapData).badge : null,
			party: startingParty.flatMap(({ id, level }) => {
				const member = byId.get(id);
				return member
					? [{
						userPokemonId: id,
						pokemonId: member.pokemonId,
						name: member.pokemon.name,
						frontSpriteUrl: member.pokemon.frontSpriteUrl,
						levelBefore: level,
						levelAfter: member.level,
						experience: experience[id] ?? 0,
					}]
					: [];
			}),
			captures: capturedIds.flatMap((id) => {
				const captured = byId.get(id);
				return captured
					? [{
						userPokemonId: id,
						pokemonId: captured.pokemonId,
						name: captured.pokemon.name,
						frontSpriteUrl: captured.pokemon.frontSpriteUrl,
						level: captured.level,
					}]
					: [];
			}),
		};
	}

	// Maps saved before gyms existed play as gym 1.
	private getStoredGym(mapData: Prisma.JsonValue): number {
		return isRoguelikeMap(mapData) ? getMapGym(mapData).number : 1;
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

	private getMapId(mapData: Prisma.JsonValue): string {
		if (
			typeof mapData !== 'object' ||
			mapData === null ||
			Array.isArray(mapData) ||
			!('mapId' in mapData) ||
			typeof mapData.mapId !== 'string'
		) {
			throw new Error('O mapa salvo para esta campanha não possui um identificador válido');
		}
		return mapData.mapId;
	}

	private toInputJson(
		value: Prisma.JsonValue,
	): Prisma.InputJsonValue | typeof Prisma.JsonNull {
		return value === null ? Prisma.JsonNull : value;
	}

	// Also undoes the evolutions: they only last until the campaign ends.
	private async healParty(
		transaction: Prisma.TransactionClient,
		userId: string,
	): Promise<void> {
		const party = await transaction.userPokemon.findMany({
			where: { userId, inParty: true },
			include: { pokemon: { select: { stats: true } } },
		});
		for (const pokemon of party) {
			await transaction.userPokemon.update({
				where: { id: pokemon.id },
				data: {
					campaignFormId: null,
					campaignStatus: null,
					campaignSleepTurns: null,
					currentHp: trainerPokemonStats(pokemon, pokemon.pokemon.stats).hp,
				},
			});
		}
	}
}
