import { Prisma } from '@prisma/client';

// The trainer's bag inside the caller's transaction. Empty stacks are removed.

export async function takeFromBag(
	transaction: Prisma.TransactionClient,
	userId: string,
	itemId: number,
	quantity = 1,
): Promise<boolean> {
	const updated = await transaction.userItem.updateMany({
		where: { userId, itemId, quantity: { gte: quantity } },
		data: { quantity: { decrement: quantity } },
	});
	if (updated.count !== 1) {
		return false;
	}
	await transaction.userItem.deleteMany({ where: { userId, itemId, quantity: { lte: 0 } } });
	return true;
}

export async function addToBag(
	transaction: Prisma.TransactionClient,
	userId: string,
	itemId: number,
	quantity = 1,
): Promise<void> {
	await transaction.userItem.upsert({
		where: { userId_itemId: { userId, itemId } },
		create: { userId, itemId, quantity },
		update: { quantity: { increment: quantity } },
	});
}
