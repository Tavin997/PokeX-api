import { ItemView, toItemView } from '../../items/application/item-views';
import { ItemListingWithDetails } from '../domain/repositories/item-market.repository';

export interface ItemListingView {
	id: string;
	status: ItemListingWithDetails['status'];
	item: ItemView;
	quantity: number;
	// Price of the whole lot.
	price: number;
	seller: { id: string; username: string };
	buyer: { id: string; username: string } | null;
	createdAt: Date;
	soldAt: Date | null;
}

export function toItemListingView(listing: ItemListingWithDetails): ItemListingView {
	return {
		id: listing.id,
		status: listing.status,
		item: toItemView(listing.item),
		quantity: listing.quantity,
		price: listing.price,
		seller: listing.seller,
		buyer: listing.buyer,
		createdAt: listing.createdAt,
		soldAt: listing.soldAt,
	};
}
