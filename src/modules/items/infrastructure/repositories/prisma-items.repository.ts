import { Injectable } from '@nestjs/common';
import { Item, PokemonCondition, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { pokemonStats } from '../../../battles/domain/battle-stats';
import { stoneEvolution } from '../../../pokemon/domain/entities/pokemon-evolution';
import {
	evolveWithItem,
	findEvolutionLinks,
	gainExperience,
	teachMove,
} from '../../../pokemon/infrastructure/pokemon-progression';
import { MAX_POKEMON_LEVEL } from '../../../users/domain/entities/pokemon-experience';
import { applyMedicine, isMedicine, ItemEffect, readItemEffect } from '../../domain/entities/item-effect';
import {
	BagEntry,
	HeldItemResult,
	ItemsRepository,
	ItemUseResult,
} from '../../domain/repositories/items.repository';
import { addToBag, takeFromBag } from '../bag';

@Injectable()
export class PrismaItemsRepository implements ItemsRepository {
	constructor(private readonly prisma: PrismaService) {}

	async findBag(userId: string): Promise<BagEntry[]> {
		const [stacks, pokemon, links, machines] = await Promise.all([
			this.prisma.userItem.findMany({
				where: { userId, quantity: { gt: 0 } },
				include: { item: true },
				orderBy: { itemId: 'asc' },
			}),
			this.prisma.userPokemon.findMany({ where: { userId }, select: { id: true, pokemonId: true, knownMoveIds: true } }),
			findEvolutionLinks(this.prisma),
			this.prisma.pokemonLearnset.findMany({ where: { method: 'MACHINE' }, select: { pokemonId: true, moveId: true } }),
		]);
		return stacks.map(({ item, quantity }) => {
			const effect = readItemEffect(item.effect);
			const compatible = pokemon.filter((entry) => {
				if (effect?.kind === 'EVOLUTION_STONE') {
					return stoneEvolution(entry.pokemonId, item.id, links) !== null;
				}
				if (effect?.kind === 'TEACH_MOVE') {
					return !entry.knownMoveIds.includes(effect.moveId) &&
						machines.some(({ pokemonId, moveId }) => pokemonId === entry.pokemonId && moveId === effect.moveId);
				}
				return false;
			});
			return { item, quantity, compatiblePokemonIds: compatible.map(({ id }) => id) };
		});
	}

	useItem(userId: string, itemId: number, userPokemonId: string): Promise<ItemUseResult> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			const stack = await transaction.userItem.findUnique({
				where: { userId_itemId: { userId, itemId } },
				include: { item: true },
			});
			const effect = stack && stack.quantity > 0 ? readItemEffect(stack.item.effect) : null;
			if (!stack || stack.quantity <= 0 || !effect) {
				return { status: 'NOT_IN_BAG' };
			}
			const pokemon = await transaction.userPokemon.findFirst({
				where: { id: userPokemonId, userId },
				include: { pokemon: { select: { stats: true } } },
			});
			if (!pokemon) {
				return { status: 'POKEMON_NOT_OWNED' };
			}
			// In battle, items go through the battle (they take the turn).
			const battle = await transaction.userMapProgress.findFirst({
				where: { userId, expiresAt: { gt: new Date() }, NOT: { activeBattleData: { equals: Prisma.DbNull } } },
				select: { id: true },
			});
			if (battle) {
				return { status: 'BATTLE_IN_PROGRESS' };
			}

			const result = await this.applyItem(transaction, userId, stack.item, effect, pokemon);
			if (result.status !== 'USED') {
				return result;
			}
			const reusable = effect.kind === 'TEACH_MOVE' && effect.reusable;
			if (!reusable && !await takeFromBag(transaction, userId, itemId)) {
				throw new Error('O item saiu da mochila durante o uso');
			}
			const updated = await transaction.userPokemon.findUniqueOrThrow({ where: { id: pokemon.id } });
			return { ...result, pokemon: updated };
		});
	}

	private async applyItem(
		transaction: Prisma.TransactionClient,
		userId: string,
		item: Item,
		effect: ItemEffect,
		pokemon: Prisma.UserPokemonGetPayload<{ include: { pokemon: { select: { stats: true } } } }>,
	): Promise<Exclude<ItemUseResult, { status: 'USED' }> | Omit<Extract<ItemUseResult, { status: 'USED' }>, 'pokemon'> & { status: 'USED' }> {
		const none = { evolutions: [], learnedMoves: [] };
		if (isMedicine(effect)) {
			const maxHp = pokemonStats(pokemon.pokemon.stats, pokemon.level).hp;
			const care = applyMedicine({
				currentHp: Math.min(pokemon.currentHp ?? maxHp, maxHp),
				maxHp,
				status: pokemon.campaignStatus,
			}, effect);
			if (!care) {
				return { status: 'NO_EFFECT' };
			}
			await transaction.userPokemon.update({
				where: { id: pokemon.id },
				data: {
					currentHp: care.currentHp,
					campaignStatus: care.status as PokemonCondition | null,
					...(care.status === null ? { campaignSleepTurns: null } : {}),
				},
			});
			return { status: 'USED', ...none };
		}
		switch (effect.kind) {
			case 'RARE_CANDY': {
				if (pokemon.level >= MAX_POKEMON_LEVEL) {
					return { status: 'MAX_LEVEL' };
				}
				const level = Math.min(MAX_POKEMON_LEVEL, pokemon.level + effect.levels);
				const progress = await gainExperience(
					transaction,
					userId,
					pokemon,
					Math.max(pokemon.experience, level ** 3),
					await findEvolutionLinks(transaction),
				);
				return { status: 'USED', ...progress };
			}
			case 'EVOLUTION_STONE': {
				const target = stoneEvolution(pokemon.pokemonId, item.id, await findEvolutionLinks(transaction));
				if (target === null) {
					return { status: 'NOT_COMPATIBLE' };
				}
				return { status: 'USED', evolutions: await evolveWithItem(transaction, userId, pokemon, target), learnedMoves: [] };
			}
			case 'TEACH_MOVE': {
				const learnable = await transaction.pokemonLearnset.findFirst({
					where: { pokemonId: pokemon.pokemonId, moveId: effect.moveId, method: 'MACHINE' },
					select: { moveId: true },
				});
				if (!learnable) {
					return { status: 'NOT_COMPATIBLE' };
				}
				if (pokemon.knownMoveIds.includes(effect.moveId)) {
					return { status: 'ALREADY_KNOWN' };
				}
				return { status: 'USED', evolutions: [], learnedMoves: await teachMove(transaction, pokemon, effect.moveId) };
			}
			default:
				return { status: 'NOT_USABLE' };
		}
	}

	setHeldItem(userId: string, userPokemonId: string, itemId: number | null): Promise<HeldItemResult> {
		return this.prisma.$transaction(async (transaction) => {
			await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
			const pokemon = await transaction.userPokemon.findFirst({ where: { id: userPokemonId, userId } });
			if (!pokemon) {
				return { status: 'POKEMON_NOT_OWNED' };
			}
			const battle = await transaction.userMapProgress.findFirst({
				where: { userId, expiresAt: { gt: new Date() }, NOT: { activeBattleData: { equals: Prisma.DbNull } } },
				select: { id: true },
			});
			if (battle) {
				return { status: 'BATTLE_IN_PROGRESS' };
			}
			if (itemId !== null) {
				const item = await transaction.item.findUnique({ where: { id: itemId } });
				if (!item || readItemEffect(item.effect)?.kind !== 'HELD') {
					return { status: 'NOT_HELD_ITEM' };
				}
				if (!await takeFromBag(transaction, userId, itemId)) {
					return { status: 'NOT_IN_BAG' };
				}
			}
			if (pokemon.heldItemId !== null) {
				await addToBag(transaction, userId, pokemon.heldItemId);
			}
			const updated = await transaction.userPokemon.update({
				where: { id: pokemon.id },
				data: { heldItemId: itemId },
				include: { heldItem: true },
			});
			return { status: 'UPDATED', pokemon: updated };
		});
	}
}
