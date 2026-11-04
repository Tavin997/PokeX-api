import {
	drawShopOffer,
	readCampaignPerks,
	readShopOffer,
	SHOP_OFFER_SIZE,
} from '../src/modules/rooms/domain/entities/campaign-perks.entity';

describe('campaign shop perks', () => {
	it('draws three different perks', () => {
		for (let attempt = 0; attempt < 50; attempt += 1) {
			const offer = drawShopOffer({});
			expect(offer).toHaveLength(SHOP_OFFER_SIZE);
			expect(new Set(offer).size).toBe(SHOP_OFFER_SIZE);
		}
	});

	it('leaves the lasting perks already taken out of later shops', () => {
		const owned = { luckyEgg: true, amuletCoin: true, leftovers: true, focusBand: true, protein: true };
		for (let attempt = 0; attempt < 50; attempt += 1) {
			const offer = drawShopOffer(owned);
			expect(offer).not.toEqual(expect.arrayContaining(['LUCKY_EGG']));
			expect(offer.some((perk) => ['LUCKY_EGG', 'AMULET_COIN', 'LEFTOVERS', 'FOCUS_BAND', 'PROTEIN'].includes(perk)))
				.toBe(false);
		}
	});

	it('draws by weight: the Master Ball is the rarest', () => {
		// The draw walks the pool in order; a roll at the very start always picks the first perk left.
		expect(drawShopOffer({}, () => 0)).toEqual(['POKE_BALLS', 'GREAT_BALL', 'MASTER_BALL']);
		// Rolls just past the Poké Balls (4) and the Great Ball (4) land on the Master Ball (weight 1).
		expect(drawShopOffer({}, () => 8)[0]).toBe('MASTER_BALL');
		expect(drawShopOffer({}, () => 9)[0]).toBe('FULL_RESTORE');
	});

	it('reads only valid saved perks and offers', () => {
		expect(readCampaignPerks({ luckyEgg: true, protein: 'yes', rareIncenseEncounters: 2, other: true }))
			.toEqual({ luckyEgg: true, rareIncenseEncounters: 2 });
		expect(readCampaignPerks(null)).toEqual({});
		expect(readShopOffer({ nodeId: 'n1', options: ['REVIVE', 'PROTEIN', 'RARE_CANDY'], chosen: null }))
			.toEqual({ nodeId: 'n1', options: ['REVIVE', 'PROTEIN', 'RARE_CANDY'], chosen: null });
		expect(readShopOffer({ nodeId: 'n1', options: ['UNKNOWN'], chosen: null })).toBeNull();
	});
});
