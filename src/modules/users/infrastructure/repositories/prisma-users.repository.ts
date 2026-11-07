import { Injectable } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { pokemonStats } from '../../../battles/domain/battle-stats';
import { createTrainerPokemon } from '../../../pokemon/infrastructure/pokemon-progression';
import { CollectionQuery, CollectionSort } from '../../domain/entities/collection-query';
import { STARTER_LEVEL } from '../../domain/entities/pokemon-experience';
import { hideEvolutionLevels } from '../../domain/entities/hidden-evolution-levels';
import {
	BattleInProgressError,
	CampaignInProgressError,
	InvalidMoveChoiceError,
	InvalidPartySlotError,
	PartyFullError,
	PokemonAlreadyInPartyError,
	PokemonNotInPartyError,
	PokemonNotOwnedError,
	PokemonOnMarketError,
	UserAlreadyHasPokemonError,
	UserNotFoundError,
} from '../../domain/errors/user-pokemon.errors';
import {
	EXPERIENCE_PER_TRAINER_LEVEL,
	RANKING_LEVEL_WEIGHT,
	RANKING_POKEDEX_WEIGHT,
} from '../../domain/entities/trainer-level';
import {
	MoveSummary,
	OnlineMatchRecord,
	RankedTrainerProfile,
	TrainerRankingEntry,
	TrainerRankingPage,
	UserPokemonWithEvolutions,
	UsersRepository,
} from '../../domain/repositories/users.repository';
import { isValidMoveChoice } from '../../../pokemon/domain/entities/pokemon-moves';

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
	heldItem: { select: { id: true, name: true, displayName: true, description: true, spriteUrl: true } },
} as const;

const moveSummarySelect = {
	id: true,
	name: true,
	type: true,
	power: true,
	accuracy: true,
	pp: true,
	damageClass: true,
} as const;

type CollectionRow = Prisma.UserPokemonGetPayload<{ include: typeof collectionInclude }>;

// Ties fall back to the Pokédex number, the highest level and the oldest capture, so every page is
// stable. The rarity enum sorts in its declared order (common → legendary).
const COLLECTION_ORDER: Record<CollectionSort, Prisma.UserPokemonOrderByWithRelationInput[]> = {
	POKEDEX_ASC: [{ pokemonId: 'asc' }, { level: 'desc' }],
	POKEDEX_DESC: [{ pokemonId: 'desc' }, { level: 'desc' }],
	RARITY_ASC: [{ pokemon: { rarity: 'asc' } }, { pokemonId: 'asc' }, { level: 'desc' }],
	RARITY_DESC: [{ pokemon: { rarity: 'desc' } }, { pokemonId: 'asc' }, { level: 'desc' }],
	LEVEL_ASC: [{ level: 'asc' }, { pokemonId: 'asc' }],
	LEVEL_DESC: [{ level: 'desc' }, { pokemonId: 'asc' }],
};

// Adds the battle attributes, which follow the level, and the moves, and keeps the drawn evolution
// levels hidden.
function mapCollectionEntry(
	{ pokemon, ...entry }: CollectionRow,
	moves: Map<number, MoveSummary>,
): UserPokemonWithEvolutions {
	const pick = (ids: number[]) => ids.flatMap((id) => {
		const move = moves.get(id);
		return move ? [move] : [];
	});
	return {
		...hideEvolutionLevels(entry),
		pokemon: mapPokemonWithEvolutions(pokemon),
		battleStats: pokemonStats(pokemon.stats, entry.level),
		moves: pick(entry.moveIds),
		knownMoves: pick(entry.knownMoveIds),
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
			const occupiedSlots = new Set(user.pokemon.map((entry) => entry.partySlot).filter((slot): slot is number => slot !== null));
			let nextPartySlot = 1;

			while (occupiedSlots.has(nextPartySlot)) {
				nextPartySlot += 1;
			}

			await createTrainerPokemon(transaction, userId, pokemonId, STARTER_LEVEL, { inParty: true, partySlot: nextPartySlot });
			const updatedUser = await transaction.user.findUniqueOrThrow({ where: { id: userId } });

			await transaction.pokedexEntry.upsert({
				where: { userId_pokemonId: { userId, pokemonId } },
				create: { userId, pokemonId, seen: true, caught: true },
				update: { seen: true, caught: true },
			});

			return updatedUser;
		});
	}

	async findPokemon(userId: string) {
		const entries = await this.prisma.userPokemon.findMany({
			where: { userId },
			include: collectionInclude,
			orderBy: [{ inParty: 'desc' }, { partySlot: 'asc' }, { createdAt: 'asc' }],
		});
		return this.withMoves(entries);
	}

	async findPokemonPage(userId: string, { page, pageSize, sort, type }: CollectionQuery) {
		const where: Prisma.UserPokemonWhereInput = {
			userId,
			...(type ? { pokemon: { types: { array_contains: [type] } } } : {}),
		};
		const [total, entries] = await Promise.all([
			this.prisma.userPokemon.count({ where }),
			this.prisma.userPokemon.findMany({
				where,
				include: collectionInclude,
				orderBy: [...COLLECTION_ORDER[sort], { createdAt: 'asc' }, { id: 'asc' }],
				skip: (page - 1) * pageSize,
				take: pageSize,
			}),
		]);
		return { total, pokemon: await this.withMoves(entries) };
	}

	async findParty(userId: string) {
		const entries = await this.prisma.userPokemon.findMany({
			where: { userId, inParty: true },
			include: collectionInclude,
			orderBy: { partySlot: 'asc' },
		});
		return this.withMoves(entries);
	}

	private async withMoves(entries: CollectionRow[]): Promise<UserPokemonWithEvolutions[]> {
		const ids = [...new Set(entries.flatMap(({ knownMoveIds, moveIds }) => [...knownMoveIds, ...moveIds]))];
		const moves = ids.length > 0
			? await this.prisma.move.findMany({ where: { id: { in: ids } }, select: moveSummarySelect })
			: [];
		const byId = new Map(moves.map((move) => [move.id, move]));
		return entries.map((entry) => mapCollectionEntry(entry, byId));
	}

	async setBattleMoves(userId: string, userPokemonId: string, moveIds: number[]): Promise<UserPokemonWithEvolutions> {
		await this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			const pokemon = await transaction.userPokemon.findFirst({ where: { id: userPokemonId, userId } });
			if (!pokemon) {
				throw new PokemonNotOwnedError();
			}
			// The campaign battle reads the moves on every turn.
			const battle = await transaction.userMapProgress.findFirst({
				where: { userId, expiresAt: { gt: new Date() }, NOT: { activeBattleData: { equals: Prisma.DbNull } } },
				select: { id: true },
			});
			if (battle) {
				throw new BattleInProgressError();
			}
			if (!isValidMoveChoice(pokemon.knownMoveIds, moveIds)) {
				throw new InvalidMoveChoiceError();
			}
			await transaction.userPokemon.update({ where: { id: pokemon.id }, data: { moveIds } });
		});
		const entry = await this.prisma.userPokemon.findUniqueOrThrow({
			where: { id: userPokemonId },
			include: collectionInclude,
		});
		const [mapped] = await this.withMoves([entry]);
		return mapped;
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
