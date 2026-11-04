import { Injectable } from '@nestjs/common';
import { Item, SaleListingStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { addToBag, takeFromBag } from '../../../items/infrastructure/bag';
import {
	InsufficientCoinsError,
	ItemListingNotFoundError,
	ItemNotFoundError,
	ItemNotInBagError,
	MarketEntryUnavailableError,
	OwnMarketEntryError,
} from '../../domain/errors/market.errors';
import {
	ItemListingPurchase,
	itemListingInclude,
	ItemListingWithDetails,
	ItemMarketRepository,
	ShopPurchase,
} from '../../domain/repositories/item-market.repository';
import { lockUser, lockUsersInOrder } from '../user-locks';

@Injectable()
export class PrismaItemMarketRepository implements ItemMarketRepository {
	constructor(private readonly prisma: PrismaService) {}

	findShopItems(): Promise<Item[]> {
		return this.prisma.item.findMany({ orderBy: [{ category: 'asc' }, { price: 'asc' }, { id: 'asc' }] });
	}

	buyShopItem(userId: string, itemId: number, quantity: number): Promise<ShopPurchase> {
		return this.prisma.$transaction(async (transaction) => {
			const coins = await lockUser(transaction, userId);
			const item = await transaction.item.findUnique({ where: { id: itemId } });
			if (!item) {
				throw new ItemNotFoundError();
			}
			const total = item.price * quantity;
			if (coins < total) {
				throw new InsufficientCoinsError();
			}
			const buyer = await transaction.user.update({
				where: { id: userId },
				data: { coins: { decrement: total } },
				select: { coins: true },
			});
			await addToBag(transaction, userId, itemId, quantity);
			const stack = await transaction.userItem.findUniqueOrThrow({ where: { userId_itemId: { userId, itemId } } });
			return { coins: buyer.coins, item, quantity: stack.quantity };
		});
	}

	findOpenItemListings(excludingUserId: string, limit: number): Promise<ItemListingWithDetails[]> {
		return this.prisma.itemListing.findMany({
			where: { status: SaleListingStatus.OPEN, sellerId: { not: excludingUserId } },
			include: itemListingInclude,
			orderBy: { createdAt: 'desc' },
			take: limit,
		});
	}

	findUserItemListings(userId: string, limit: number): Promise<ItemListingWithDetails[]> {
		return this.prisma.itemListing.findMany({
			where: { OR: [{ sellerId: userId }, { buyerId: userId }] },
			include: itemListingInclude,
			orderBy: { createdAt: 'desc' },
			take: limit,
		});
	}

	createItemListing(userId: string, itemId: number, quantity: number, price: number): Promise<ItemListingWithDetails> {
		return this.prisma.$transaction(async (transaction) => {
			await lockUser(transaction, userId);
			if (!await takeFromBag(transaction, userId, itemId, quantity)) {
				throw new ItemNotInBagError();
			}
			return transaction.itemListing.create({
				data: { sellerId: userId, itemId, quantity, price },
				include: itemListingInclude,
			});
		});
	}

	buyItemListing(listingId: string, buyerId: string): Promise<ItemListingPurchase> {
		return this.prisma.$transaction(async (transaction) => {
			const locked = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM item_listings WHERE id = ${listingId} FOR UPDATE
			`;
			if (locked.length === 0) {
				throw new ItemListingNotFoundError();
			}
			const listing = await transaction.itemListing.findUniqueOrThrow({ where: { id: listingId } });
			if (listing.status !== SaleListingStatus.OPEN) {
				throw new MarketEntryUnavailableError('Este item não está mais à venda');
			}
			if (listing.sellerId === buyerId) {
				throw new OwnMarketEntryError('Você não pode comprar o próprio anúncio');
			}
			const coins = await lockUsersInOrder(transaction, [listing.sellerId, buyerId]);
			if ((coins.get(buyerId) ?? 0) < listing.price) {
				throw new InsufficientCoinsError();
			}
			const buyer = await transaction.user.update({
				where: { id: buyerId },
				data: { coins: { decrement: listing.price } },
				select: { coins: true },
			});
			await transaction.user.update({
				where: { id: listing.sellerId },
				data: { coins: { increment: listing.price } },
			});
			await addToBag(transaction, buyerId, listing.itemId, listing.quantity);
			const sold = await transaction.itemListing.update({
				where: { id: listingId },
				data: { status: SaleListingStatus.SOLD, buyerId, soldAt: new Date() },
				include: itemListingInclude,
			});
			return { coins: buyer.coins, listing: sold };
		});
	}

	cancelItemListing(listingId: string, userId: string): Promise<ItemListingWithDetails> {
		return this.prisma.$transaction(async (transaction) => {
			const locked = await transaction.$queryRaw<Array<{ id: string }>>`
				SELECT id FROM item_listings WHERE id = ${listingId} FOR UPDATE
			`;
			if (locked.length === 0) {
				throw new ItemListingNotFoundError();
			}
			const listing = await transaction.itemListing.findUniqueOrThrow({ where: { id: listingId } });
			if (listing.sellerId !== userId) {
				throw new ItemListingNotFoundError();
			}
			if (listing.status !== SaleListingStatus.OPEN) {
				throw new MarketEntryUnavailableError('Este anúncio não está mais aberto');
			}
			await addToBag(transaction, userId, listing.itemId, listing.quantity);
			return transaction.itemListing.update({
				where: { id: listingId },
				data: { status: SaleListingStatus.CANCELLED },
				include: itemListingInclude,
			});
		});
	}
}
