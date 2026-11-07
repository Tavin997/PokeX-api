import { Injectable } from '@nestjs/common';
import { CampaignHistory, CampaignResult, Item, PokemonCondition, Prisma, UserMapProgress } from '@prisma/client';
import { pokemonStats } from '../../../battles/domain/battle-stats';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { takeFromBag } from '../../../items/infrastructure/bag';
import {
	createTrainerPokemon,
	findEvolutionLinks,
	gainExperience,
} from '../../../pokemon/infrastructure/pokemon-progression';
import { isAbleToBattle } from '../../../users/domain/entities/pokemon-health';
import { MAX_POKEMON_LEVEL } from '../../../users/domain/entities/pokemon-experience';
import { BALL_ITEM_NAMES, CAPTURE_BALLS } from '../../domain/entities/capture-balls';
import { CAMPAIGN_VICTORY_COINS, STARTING_POKE_BALLS } from '../../domain/entities/match-rewards';
import {
	lastingPerkFlag,
	POKE_BALL_PACK,
	RARE_CANDY_LEVELS,
	RARE_INCENSE_ENCOUNTERS,
	readCampaignPerks,
	readShopOffer,
	ShopPerk,
} from '../../domain/entities/campaign-perks.entity';
import { getMapGym, isRoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import {
	addCampaignExperience,
	CampaignSummary,
	readCampaignExperience,
	readStartingParty,
} from '../../domain/entities/campaign-summary.entity';
import {
	BallCounts,
	BattleCaptureResolution,
	BattleItemUse,
	BattleUpdateResult,
	CaptureBall,
	CampaignFinishResult,
	CampaignPartyPokemon,
	BattleExperienceAward,
	LearnedMoveEvent,
	NodeEntryUpdate,
	PerkChoiceResult,
	PokemonEvolutionEvent,
	UserMapRepository,
} from '../../domain/repositories/user-map.repository';

class CampaignUpdateRejectedError extends Error {}

// Campaign columns of the balls it gives (Ultra Balls only come from the bag).
const BALL_COLUMNS: Record<CaptureBall, 'pokeBalls' | 'greatBalls' | 'masterBalls' | null> = {
	POKE_BALL: 'pokeBalls',
	GREAT_BALL: 'greatBalls',
	ULTRA_BALL: null,
	MASTER_BALL: 'masterBalls',
};
const BALL_COUNT_KEYS: Record<CaptureBall, keyof BallCounts> = {
	POKE_BALL: 'pokeBalls',
	GREAT_BALL: 'greatBalls',
	ULTRA_BALL: 'ultraBalls',
	MASTER_BALL: 'masterBalls',
};

const campaignPartyInclude = { pokemon: true, heldItem: true } as const;

function toCampaignPartyPokemon(
	member: Prisma.UserPokemonGetPayload<{ include: typeof campaignPartyInclude }>,
): CampaignPartyPokemon {
	return { ...member, battleStats: pokemonStats(member.pokemon.stats, member.level) };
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
				create: { userId, mapData: map, partyData: party, createdAt: startedAt, expiresAt, pokeBalls: STARTING_POKE_BALLS },
				update: {
					mapData: map,
					partyData: party,
					createdAt: startedAt,
					expiresAt,
					currentNodeId: null,
					visitedNodeIds: [],
					activeEncounterPokemonId: null,
					activeEncounterLevel: null,
					pendingCapturePokemonId: null,
					pendingCaptureLevel: null,
					activeBattleData: Prisma.DbNull,
					pokeBalls: STARTING_POKE_BALLS,
					greatBalls: 0,
					masterBalls: 0,
					perks: {},
					shopOffer: Prisma.DbNull,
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
			// A boss defeat also clears the encounter, so a victory needs someone still standing.
			const party = await transaction.userPokemon.findMany({
				where: { userId, inParty: true },
				select: { currentHp: true },
			});
			if (result === 'VICTORY' && !party.some(isAbleToBattle)) {
				return { status: 'NOT_COMPLETE' };
			}
			if (result === 'DEFEAT' && party.some(isAbleToBattle)) {
				return { status: 'NOT_DEFEATED' };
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
		update?: NodeEntryUpdate,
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
					activeEncounterLevel: encounterPokemonId === null ? null : update?.encounterLevel ?? null,
					pendingCapturePokemonId: null,
					pendingCaptureLevel: null,
					activeBattleData: Prisma.DbNull,
					// Leaving a shop closes its offer, chosen or not.
					shopOffer: update?.shopOffer ? JSON.parse(JSON.stringify(update.shopOffer)) : Prisma.DbNull,
					...(update?.perks ? { perks: JSON.parse(JSON.stringify(update.perks)) } : {}),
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
				await this.healParty(transaction, userId);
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
		itemUse: BattleItemUse | null = null,
	): Promise<BattleUpdateResult | null> {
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
					return null;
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
					return null;
				}
				if (itemUse) {
					if (!await takeFromBag(transaction, userId, itemUse.itemId)) {
						throw new CampaignUpdateRejectedError();
					}
					if (itemUse.target) {
						const target = await transaction.userPokemon.updateMany({
							where: { id: itemUse.target.userPokemonId, userId, inParty: true },
							data: {
								currentHp: itemUse.target.currentHp,
								campaignStatus: itemUse.target.status,
								...(itemUse.target.status === null ? { campaignSleepTurns: null } : {}),
							},
						});
						if (target.count !== 1) {
							throw new CampaignUpdateRejectedError();
						}
					}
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
								activeEncounterLevel: null,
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

				const links = experienceAwards.length > 0 ? await findEvolutionLinks(transaction) : [];
				const evolutions: PokemonEvolutionEvent[] = [];
				const learnedMoves: LearnedMoveEvent[] = [];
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
						include: { pokemon: { select: { stats: true } } },
					});
					if (!pokemon) {
						throw new Error('Um Pokémon participante da batalha não pertence à party do usuário');
					}

					const progress = await gainExperience(
						transaction,
						userId,
						pokemon,
						pokemon.experience + award.experience,
						links,
					);
					evolutions.push(...progress.evolutions);
					learnedMoves.push(...progress.learnedMoves);
				}
				return { evolutions, learnedMoves };
			});
		} catch (error) {
			if (error instanceof CampaignUpdateRejectedError) {
				return null;
			}
			throw error;
		}
	}

	async resolvePendingCapture(
		userId: string,
		captureSucceeded: boolean,
		expectedPokemonId: number,
		ball: CaptureBall = 'POKE_BALL',
	): Promise<BattleCaptureResolution> {
		const column = BALL_COLUMNS[ball];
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
			// Every attempt spends the ball thrown, caught or not: the campaign's first, then the bag's.
			const fromCampaign = column !== null && progress[column] > 0;
			if (!fromCampaign) {
				const bagBall = await transaction.item.findUnique({ where: { name: BALL_ITEM_NAMES[ball] }, select: { id: true } });
				if (!bagBall || !await takeFromBag(transaction, userId, bagBall.id)) {
					return { status: 'NO_BALL' };
				}
			}

			const resolved = await transaction.userMapProgress.updateMany({
				where: {
					userId,
					pendingCapturePokemonId: progress.pendingCapturePokemonId,
					pendingCaptureLevel: progress.pendingCaptureLevel,
					activeBattleData: { equals: Prisma.DbNull },
					activeEncounterPokemonId: null,
					...(fromCampaign && column ? { [column]: { gt: 0 } } : {}),
					expiresAt: { gt: new Date() },
				},
				data: {
					pendingCapturePokemonId: null,
					pendingCaptureLevel: null,
					...(fromCampaign && column ? { [column]: { decrement: 1 } } : {}),
				},
			});
			if (resolved.count !== 1) {
				throw new Error('A captura pendente mudou durante a tentativa');
			}

			const pokemonId = progress.pendingCapturePokemonId;
			await transaction.pokedexEntry.upsert({
				where: { userId_pokemonId: { userId, pokemonId } },
				create: { userId, pokemonId, seen: true, caught: captureSucceeded },
				update: captureSucceeded
					? { seen: true, caught: true }
					: { seen: true },
			});
			const balls = await this.countBalls(transaction, userId, {
				pokeBalls: progress.pokeBalls,
				greatBalls: progress.greatBalls,
				masterBalls: progress.masterBalls,
				...(fromCampaign && column ? { [column]: progress[column] - 1 } : {}),
			});
			if (!captureSucceeded) {
				return { status: 'FAILED', balls };
			}

			// A wild Pokémon past its drawn levels arrives evolved, as if it had leveled up with the trainer.
			// Trainers may hold several Pokémon of one species: a capture always adds a new one.
			const level = Math.min(progress.pendingCaptureLevel, 100);
			const { pokemon, evolutions } = await createTrainerPokemon(transaction, userId, pokemonId, level);
			const sameSpecies = await transaction.userPokemon.count({
				where: { userId, pokemonId: pokemon.pokemonId, id: { not: pokemon.id } },
			});
			await transaction.userMapProgress.update({
				where: { userId },
				data: { capturedPokemonIds: { push: pokemon.id } },
			});
			return {
				status: 'CAPTURED',
				pokemon,
				alreadyOwned: sameSpecies > 0,
				evolutions,
				balls,
			};
		});
	}

	async choosePerk(
		userId: string,
		nodeId: string,
		perk: ShopPerk,
		userPokemonId: string | null,
	): Promise<PerkChoiceResult> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			await transaction.$queryRaw`SELECT id FROM user_map_progress WHERE user_id = ${userId} FOR UPDATE`;
			const progress = await transaction.userMapProgress.findUnique({ where: { userId } });
			const offer = readShopOffer(progress?.shopOffer ?? null);
			if (
				!progress ||
				progress.expiresAt <= new Date() ||
				progress.currentNodeId !== nodeId ||
				progress.activeBattleData !== null ||
				!offer ||
				offer.nodeId !== nodeId
			) {
				return { status: 'UNAVAILABLE' };
			}
			if (offer.chosen !== null) {
				return { status: 'ALREADY_CHOSEN' };
			}
			if (!offer.options.includes(perk)) {
				return { status: 'NOT_OFFERED' };
			}

			const perks = readCampaignPerks(progress.perks);
			const data: Prisma.UserMapProgressUpdateInput = { shopOffer: { ...offer, chosen: perk } };
			let evolutions: PokemonEvolutionEvent[] = [];
			let learnedMoves: LearnedMoveEvent[] = [];
			switch (perk) {
				case 'POKE_BALLS':
					data.pokeBalls = { increment: POKE_BALL_PACK };
					break;
				case 'GREAT_BALL':
					data.greatBalls = { increment: 1 };
					break;
				case 'MASTER_BALL':
					data.masterBalls = { increment: 1 };
					break;
				case 'FULL_RESTORE':
					await this.healParty(transaction, userId);
					break;
				case 'REVIVE':
					await this.reviveParty(transaction, userId);
					break;
				case 'RARE_CANDY': {
					if (userPokemonId === null) {
						return { status: 'POKEMON_REQUIRED' };
					}
					const pokemon = await transaction.userPokemon.findFirst({
						where: { id: userPokemonId, userId, inParty: true },
						include: { pokemon: { select: { stats: true } } },
					});
					if (!pokemon) {
						return { status: 'POKEMON_NOT_IN_PARTY' };
					}
					if (pokemon.level >= MAX_POKEMON_LEVEL) {
						return { status: 'MAX_LEVEL' };
					}
					const level = Math.min(MAX_POKEMON_LEVEL, pokemon.level + RARE_CANDY_LEVELS);
					({ evolutions, learnedMoves } = await gainExperience(
						transaction,
						userId,
						pokemon,
						Math.max(pokemon.experience, level ** 3),
						await findEvolutionLinks(transaction),
					));
					break;
				}
				case 'RARE_INCENSE':
					data.perks = {
						...perks,
						rareIncenseEncounters: (perks.rareIncenseEncounters ?? 0) + RARE_INCENSE_ENCOUNTERS,
					};
					break;
				default: {
					const flag = lastingPerkFlag(perk);
					if (flag) {
						data.perks = { ...perks, [flag]: true };
					}
				}
			}
			const updated = await transaction.userMapProgress.update({ where: { userId }, data });
			return { status: 'APPLIED', progress: updated, evolutions, learnedMoves };
		});
	}

	// Revive: fainted party Pokémon come back with half of their maximum HP.
	private async reviveParty(transaction: Prisma.TransactionClient, userId: string): Promise<void> {
		const fainted = await transaction.userPokemon.findMany({
			where: { userId, inParty: true, currentHp: { lte: 0 } },
			include: { pokemon: { select: { stats: true } } },
		});
		for (const pokemon of fainted) {
			await transaction.userPokemon.update({
				where: { id: pokemon.id },
				data: { currentHp: Math.floor(pokemonStats(pokemon.pokemon.stats, pokemon.level).hp / 2) },
			});
		}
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

	async findBallCounts(userId: string): Promise<BallCounts> {
		return this.countBalls(this.prisma, userId);
	}

	async findBagItem(userId: string, itemId: number): Promise<{ item: Item; quantity: number } | null> {
		const stack = await this.prisma.userItem.findUnique({
			where: { userId_itemId: { userId, itemId } },
			include: { item: true },
		});
		return stack && stack.quantity > 0 ? { item: stack.item, quantity: stack.quantity } : null;
	}

	// The campaign's balls plus the bag's (`campaign`: the campaign's counts when already known).
	private async countBalls(
		transaction: Prisma.TransactionClient,
		userId: string,
		campaign?: { pokeBalls: number; greatBalls: number; masterBalls: number },
	): Promise<BallCounts> {
		const [progress, bag] = await Promise.all([
			campaign ?? transaction.userMapProgress.findUnique({
				where: { userId },
				select: { pokeBalls: true, greatBalls: true, masterBalls: true },
			}),
			transaction.userItem.findMany({
				where: { userId, item: { name: { in: Object.values(BALL_ITEM_NAMES) } } },
				select: { quantity: true, item: { select: { name: true } } },
			}),
		]);
		const counts: BallCounts = { pokeBalls: 0, greatBalls: 0, ultraBalls: 0, masterBalls: 0 };
		for (const ball of CAPTURE_BALLS) {
			const column = BALL_COLUMNS[ball];
			const inBag = bag.find(({ item }) => item.name === BALL_ITEM_NAMES[ball])?.quantity ?? 0;
			counts[BALL_COUNT_KEYS[ball]] = (column && progress ? progress[column] : 0) + inBag;
		}
		return counts;
	}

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
					campaignStatus: null,
					campaignSleepTurns: null,
					currentHp: pokemonStats(pokemon.pokemon.stats, pokemon.level).hp,
				},
			});
		}
	}
}
