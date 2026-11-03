import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	availableStatPoints,
	readBaseStats,
	readStatPoints,
	STAT_NAMES,
	StatPoints,
	trainerPokemonStats,
} from '../../../battles/domain/battle-stats';
import {
	CampaignInProgressError,
	EvolvedPokemonPartyError,
	InsufficientStatPointsError,
	PokemonInBattleError,
	InvalidPartySlotError,
	PartyFullError,
	PokemonAlreadyInPartyError,
	PokemonNotInPartyError,
	PokemonNotOwnedError,
	PokemonOnMarketError,
	UserAlreadyHasPokemonError,
	UserNotFoundError,
} from '../../domain/errors/user-pokemon.errors';
import { calculateMaxHp } from '../../domain/entities/pokemon-health';
import {
	EXPERIENCE_PER_TRAINER_LEVEL,
	RANKING_LEVEL_WEIGHT,
	RANKING_POKEDEX_WEIGHT,
} from '../../domain/entities/trainer-level';
import {
	OnlineMatchRecord,
	RankedTrainerProfile,
	TrainerRankingEntry,
	TrainerRankingPage,
	UsersRepository,
} from '../../domain/repositories/users.repository';

const evolutionPokemonSelect = {
	id: true,
	name: true,
	rarity: true,
	frontSpriteUrl: true,
	backSpriteUrl: true,
	types: true,
	stats: true,
} as const;

const pokemonWithEvolutions = {
	include: {
		evolutionsFrom: {
			include: { toPokemon: { select: evolutionPokemonSelect } },
			orderBy: { toPokemonId: 'asc' as const },
		},
		evolutionsTo: { select: { fromPokemonId: true } },
	},
};

function mapPokemonWithEvolutions(
	pokemon: Prisma.PokemonGetPayload<{ include: typeof pokemonWithEvolutions.include }>,
) {
	const { evolutionsFrom, evolutionsTo, ...species } = pokemon;
	return {
		...species,
		isEvolution: evolutionsTo.length > 0,
		evolutions: evolutionsFrom.map(({ toPokemon }) => toPokemon),
	};
}

const collectionInclude = {
	pokemon: pokemonWithEvolutions,
	campaignForm: { select: { stats: true } },
} as const;

// Adds the battle attributes (in the campaign form, when evolved) and the attribute points.
function mapCollectionEntry({
	pokemon,
	campaignForm,
	...entry
}: Prisma.UserPokemonGetPayload<{ include: typeof collectionInclude }>) {
	const base = readBaseStats(pokemon.stats);
	const statPoints = readStatPoints(entry.statPoints, base, entry.level);
	return {
		...entry,
		pokemon: mapPokemonWithEvolutions(pokemon),
		battleStats: trainerPokemonStats(entry, pokemon.stats, campaignForm?.stats),
		statPoints,
		availableStatPoints: availableStatPoints(base, entry.level, statPoints),
	};
}

@Injectable()
export class PrismaUsersRepository implements UsersRepository {
	constructor(private readonly prisma: PrismaService) {}

	findById(userId: string): Promise<User | null> {
		return this.prisma.user.findUnique({
			where: { id: userId },
		});
	}

	async findTrainerRanking(page: number, pageSize: number): Promise<TrainerRankingPage> {
		const offset = (page - 1) * pageSize;
		const [total, trainers] = await Promise.all([
			this.prisma.user.count(),
			this.prisma.$queryRaw<TrainerRankingEntry[]>`
				WITH ${this.rankedTrainersSql()}
				SELECT id, username, "createdAt", experience, "level", "pokedexCount", "averagePokemonLevel", "score"
				FROM ranked_trainers
				ORDER BY position
				LIMIT ${pageSize} OFFSET ${offset}
			`,
		]);

		return { total, trainers };
	}

	async findRankedTrainerProfile(userId: string): Promise<RankedTrainerProfile | null> {
		const [rankedTrainer] = await this.prisma.$queryRaw<Array<TrainerRankingEntry & {
			position: bigint;
		}>>`
			WITH ${this.rankedTrainersSql()}
			SELECT id, username, "createdAt", experience, "level", "pokedexCount", "averagePokemonLevel", "score", position
			FROM ranked_trainers
			WHERE id = ${userId}
		`;
		if (!rankedTrainer) {
			return null;
		}

		const party = await this.findParty(userId);
		return {
			...rankedTrainer,
			position: Number(rankedTrainer.position),
			party,
		};
	}

	findOnlineMatches(userId: string, limit: number): Promise<OnlineMatchRecord[]> {
		return this.prisma.onlineMatch.findMany({
			where: { OR: [{ winnerId: userId }, { loserId: userId }] },
			include: {
				winner: { select: { id: true, username: true } },
				loser: { select: { id: true, username: true } },
			},
			orderBy: { finishedAt: 'desc' },
			take: limit,
		});
	}

	// Score = caught species × weight + trainer level × weight; ties go to the higher
	// average Pokémon level, then to the older account.
	private rankedTrainersSql(): Prisma.Sql {
		return Prisma.sql`
			trainer_stats AS (
				SELECT
					u.id,
					u.username,
					u.created_at AS "createdAt",
					u.experience,
					(FLOOR(u.experience / ${EXPERIENCE_PER_TRAINER_LEVEL}::NUMERIC) + 1)::INTEGER AS "level",
					COALESCE(pokedex.pokedex_count, 0)::INTEGER AS "pokedexCount",
					COALESCE(pokemon.average_level, 0)::DOUBLE PRECISION AS "averagePokemonLevel"
				FROM users u
				LEFT JOIN (
					SELECT user_id, COUNT(*) FILTER (WHERE caught)::INTEGER AS pokedex_count
					FROM pokedex_entries
					GROUP BY user_id
				) pokedex ON pokedex.user_id = u.id
				LEFT JOIN (
					SELECT user_id, AVG(level)::DOUBLE PRECISION AS average_level
					FROM user_pokemon
					GROUP BY user_id
				) pokemon ON pokemon.user_id = u.id
			),
			scored_trainers AS (
				SELECT
					trainer_stats.*,
					("pokedexCount" * ${RANKING_POKEDEX_WEIGHT}::INTEGER + "level" * ${RANKING_LEVEL_WEIGHT}::INTEGER)::INTEGER AS "score"
				FROM trainer_stats
			),
			ranked_trainers AS (
				SELECT
					scored_trainers.*,
					ROW_NUMBER() OVER (
						ORDER BY "score" DESC, "averagePokemonLevel" DESC, "createdAt" ASC, id ASC
					) AS position
				FROM scored_trainers
			)
		`;
	}

	async assignStarterPokemon(userId: string, pokemonId: number): Promise<User> {
		return this.prisma.$transaction(async (transaction) => {
			const lockedUsers = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM users WHERE id = ${userId} FOR UPDATE
			`;
			if (lockedUsers.length === 0) {
				throw new UserNotFoundError();
			}

			const user = await transaction.user.findUnique({
				where: { id: userId },
				select: {
					id: true,
					pokemon: { select: { id: true, partySlot: true } },
				},
			});

			if (!user) {
				throw new UserNotFoundError();
			}
			if (user.pokemon.length > 0) {
				throw new UserAlreadyHasPokemonError();
			}
			const pokemonSpecies = await transaction.pokemon.findUniqueOrThrow({
				where: { id: pokemonId },
				select: { stats: true },
			});

			const occupiedSlots = new Set(user.pokemon.map((entry) => entry.partySlot).filter((slot): slot is number => slot !== null));
			let nextPartySlot = 1;

			while (occupiedSlots.has(nextPartySlot)) {
				nextPartySlot += 1;
			}

			const updatedUser = await transaction.user.update({
				where: { id: userId },
				data: {
					pokemon: {
						create: {
							pokemonId,
							inParty: true,
							partySlot: nextPartySlot,
							experience: 0,
							level: 1,
							currentHp: calculateMaxHp(pokemonSpecies.stats, 1),
						},
					},
				},
			});

			await transaction.pokedexEntry.upsert({
				where: { userId_pokemonId: { userId, pokemonId } },
				create: { userId, pokemonId, seen: true, caught: true },
				update: { seen: true, caught: true },
			});

			return updatedUser;
		});
	}

	findPokemon(userId: string) {
		return this.prisma.userPokemon.findMany({
			where: { userId },
			include: collectionInclude,
			orderBy: [{ inParty: 'desc' }, { partySlot: 'asc' }, { createdAt: 'asc' }],
		}).then((entries) => entries.map(mapCollectionEntry));
	}

	findParty(userId: string) {
		return this.prisma.userPokemon.findMany({
			where: { userId, inParty: true },
			include: collectionInclude,
			orderBy: { partySlot: 'asc' },
		}).then((entries) => entries.map(mapCollectionEntry));
	}

	// Points go on top of what the Pokémon has; HP points also raise the current HP (a fainted
	// Pokémon stays fainted).
	addStatPoints(userId: string, userPokemonId: string, points: StatPoints): Promise<void> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			const pokemon = await transaction.userPokemon.findUnique({
				where: { id: userPokemonId },
				include: { pokemon: { select: { stats: true } } },
			});
			if (!pokemon || pokemon.userId !== userId) {
				throw new PokemonNotOwnedError();
			}
			const progress = await transaction.userMapProgress.findUnique({
				where: { userId },
				select: { activeBattleData: true, expiresAt: true },
			});
			if (pokemon.inParty && progress && progress.expiresAt > new Date() && progress.activeBattleData !== null) {
				throw new PokemonInBattleError();
			}

			const base = readBaseStats(pokemon.pokemon.stats);
			const current = readStatPoints(pokemon.statPoints, base, pokemon.level);
			const added = STAT_NAMES.reduce((total, name) => total + (points[name] ?? 0), 0);
			if (added > availableStatPoints(base, pokemon.level, current)) {
				throw new InsufficientStatPointsError();
			}
			const next: StatPoints = {};
			for (const name of STAT_NAMES) {
				next[name] = (current[name] ?? 0) + (points[name] ?? 0);
			}
			await transaction.userPokemon.update({
				where: { id: pokemon.id },
				data: {
					statPoints: next,
					...(pokemon.currentHp !== null && pokemon.currentHp > 0 && (points.hp ?? 0) > 0
						? { currentHp: pokemon.currentHp + (points.hp ?? 0) }
						: {}),
				},
			});
		});
	}

	async findPokedex(userId: string) {
		const allPokemon = await this.prisma.pokemon.findMany({
			select: {
				id: true,
				name: true,
				rarity: true,
				frontSpriteUrl: true,
				backSpriteUrl: true,
				types: true,
				stats: true,
				evolutionsFrom: {
					select: {
						toPokemon: { select: evolutionPokemonSelect },
					},
					orderBy: { toPokemonId: 'asc' },
				},
			},
			orderBy: { id: 'asc' },
		});

		const user = await this.prisma.user.findUnique({
			where: { id: userId },
			include: {
				pokedex: {
					select: {
						pokemonId: true,
						seen: true,
						caught: true,
					},
				},
			},
		});

		const userEntries = user?.pokedex ?? [];
		const entryMap = new Map<number, { seen: boolean; caught: boolean }>(
			userEntries.map((entry: { pokemonId: number; seen: boolean; caught: boolean }) => [
				entry.pokemonId,
				{ seen: entry.seen, caught: entry.caught },
			]),
		);

		return allPokemon.map(({ evolutionsFrom, ...pokemon }) => {
			const status: { seen: boolean; caught: boolean } =
				entryMap.get(pokemon.id) ?? { seen: false, caught: false };

			return {
				pokemonId: pokemon.id,
				name: pokemon.name,
				rarity: pokemon.rarity,
				frontSpriteUrl: pokemon.frontSpriteUrl,
				backSpriteUrl: pokemon.backSpriteUrl,
				types: pokemon.types,
				stats: pokemon.stats,
				evolutions: evolutionsFrom.map(({ toPokemon }) => toPokemon),
				seen: status.seen,
				caught: status.caught,
			};
		});
	}

	async addPokemonToParty(userId: string, userPokemonId: string) {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			if (await this.hasActiveCampaign(transaction, userId)) {
				throw new CampaignInProgressError();
			}
			const pokemon = await transaction.userPokemon.findUnique({
				where: { id: userPokemonId },
			});
			if (!pokemon || pokemon.userId !== userId) {
				throw new PokemonNotOwnedError();
			}
			if (pokemon.inParty) {
				throw new PokemonAlreadyInPartyError();
			}
			const [openTradeOffer, openSaleListing] = await Promise.all([
				transaction.tradeOffer.findFirst({
					where: { offeredUserPokemonId: userPokemonId, status: 'OPEN' },
					select: { id: true },
				}),
				transaction.saleListing.findFirst({
					where: { userPokemonId, status: 'OPEN' },
					select: { id: true },
				}),
			]);
			if (openTradeOffer || openSaleListing) {
				throw new PokemonOnMarketError();
			}
			// Evolutions are only reached by evolving the base Pokémon during a battle.
			const evolvesFrom = await transaction.pokemonEvolution.findFirst({
				where: { toPokemonId: pokemon.pokemonId },
				select: { fromPokemonId: true },
			});
			if (evolvesFrom) {
				throw new EvolvedPokemonPartyError();
			}

			const partyPokemon = await transaction.userPokemon.findMany({
				where: { userId, inParty: true },
				select: { partySlot: true },
			});
			if (partyPokemon.length >= 6) {
				throw new PartyFullError();
			}

			const occupiedSlots = new Set(
				partyPokemon
					.map(({ partySlot }) => partySlot)
					.filter((slot): slot is number => slot !== null),
			);
			let partySlot = 1;

			while (occupiedSlots.has(partySlot)) {
				partySlot += 1;
			}

			return transaction.userPokemon.update({
				where: { id: userPokemonId },
				data: {
					inParty: true,
					partySlot,
				},
			});
		});
	}

	// Moving onto an occupied slot swaps the two Pokémon. Slots stay unique per user,
	// so the moved Pokémon leaves its slot before the other one takes it.
	movePartyPokemon(userId: string, userPokemonId: string, slot: number): Promise<void> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			const pokemon = await transaction.userPokemon.findUnique({ where: { id: userPokemonId } });
			if (!pokemon || pokemon.userId !== userId) {
				throw new PokemonNotOwnedError();
			}
			if (!pokemon.inParty || pokemon.partySlot === null) {
				throw new PokemonNotInPartyError();
			}
			const party = await transaction.userPokemon.findMany({
				where: { userId, inParty: true },
				select: { id: true, partySlot: true },
			});
			if (slot > party.length) {
				throw new InvalidPartySlotError();
			}
			if (pokemon.partySlot === slot) {
				return;
			}

			const occupant = party.find((member) => member.partySlot === slot);
			await transaction.userPokemon.update({ where: { id: pokemon.id }, data: { partySlot: null } });
			if (occupant) {
				await transaction.userPokemon.update({
					where: { id: occupant.id },
					data: { partySlot: pokemon.partySlot },
				});
			}
			await transaction.userPokemon.update({ where: { id: pokemon.id }, data: { partySlot: slot } });
		});
	}

	async removePokemonFromParty(userId: string, userPokemonId: string) {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			if (await this.hasActiveCampaign(transaction, userId)) {
				throw new CampaignInProgressError();
			}
			const pokemon = await transaction.userPokemon.findUnique({
				where: { id: userPokemonId },
			});
			if (!pokemon || pokemon.userId !== userId) {
				throw new PokemonNotOwnedError();
			}
			if (!pokemon.inParty) {
				throw new PokemonNotInPartyError();
			}

			const removedPokemon = await transaction.userPokemon.update({
				where: { id: userPokemonId },
				data: { inParty: false, partySlot: null },
			});
			const remainingParty = await transaction.userPokemon.findMany({
				where: { userId, inParty: true },
				orderBy: { partySlot: 'asc' },
				select: { id: true, partySlot: true },
			});

			for (const [index, member] of remainingParty.entries()) {
				const nextSlot = index + 1;
				if (member.partySlot !== nextSlot) {
					await transaction.userPokemon.update({
						where: { id: member.id },
						data: { partySlot: nextSlot },
					});
				}
			}

			return removedPokemon;
		});
	}

	private async hasActiveCampaign(
		transaction: Prisma.TransactionClient,
		userId: string,
	): Promise<boolean> {
		const progress = await transaction.userMapProgress.findUnique({
			where: { userId },
			select: { expiresAt: true },
		});
		return progress !== null && progress.expiresAt > new Date();
	}
}
