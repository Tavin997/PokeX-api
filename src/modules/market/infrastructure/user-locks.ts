import { Prisma } from '@prisma/client';
import { MarketUserNotFoundError } from '../domain/errors/market.errors';

// Locks the trainer's row and returns their coins.
export async function lockUser(transaction: Prisma.TransactionClient, userId: string): Promise<number> {
	const users = await transaction.$queryRaw<Array<{ id: string; coins: number }>>`
		SELECT id, coins FROM users WHERE id = ${userId} FOR UPDATE
	`;
	if (users.length === 0) {
		throw new MarketUserNotFoundError();
	}
	return users[0].coins;
}

// Two trainers are always locked in id order so crossed operations cannot deadlock.
export async function lockUsersInOrder(
	transaction: Prisma.TransactionClient,
	userIds: string[],
): Promise<Map<string, number>> {
	const coins = new Map<string, number>();
	for (const id of [...userIds].sort()) {
		coins.set(id, await lockUser(transaction, id));
	}
	return coins;
}
