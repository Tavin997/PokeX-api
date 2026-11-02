import { RARITY_RULES } from '../src/modules/pokemon/domain/entities/pokemon-rarity';
import {
	EncounterCandidate,
	filterEncounterPool,
	pickEncounterSpecies,
} from '../src/modules/rooms/domain/entities/encounter-rules';
import { GYMS } from '../src/modules/rooms/domain/entities/gym.entity';

const rarities = require('../prisma/pokemon-gen1-rarities.json') as Array<{ pokemonId: number; rarity: EncounterCandidate['rarity'] }>;
const seed = require('../prisma/pokemon-seed-data.json') as { pokemon: Array<{ id: number; types: string[] }> };
const candidates: EncounterCandidate[] = seed.pokemon.slice(0, 151).map(({ id, types }) => ({
	id,
	types,
	rarity: rarities.find(({ pokemonId }) => pokemonId === id)!.rarity,
}));
const [brock, , surge, erika, , sabrina] = GYMS;

describe('campaign encounter rules', () => {
	it('only uses the gym type and keeps epic species out of the first three gyms', () => {
		const pool = filterEncounterPool(candidates, brock, 'BATTLE');

		expect(pool.length).toBeGreaterThan(0);
		expect(pool.every(({ types }) => (types as string[]).includes('rock'))).toBe(true);
		expect(pool.map(({ id }) => id)).not.toContain(142);
		expect(filterEncounterPool(candidates, erika, 'BATTLE').some(({ rarity }) => rarity === 'EPIC')).toBe(true);
	});

	it('only lets mythical and legendary species appear as bosses from gym 4', () => {
		const battlePool = filterEncounterPool(candidates, sabrina, 'BATTLE').map(({ id }) => id);
		const bossPool = filterEncounterPool(candidates, sabrina, 'BOSS').map(({ id }) => id);

		expect(battlePool).not.toContain(150);
		expect(battlePool).not.toContain(151);
		expect(bossPool).toEqual(expect.arrayContaining([150, 151]));
		expect(filterEncounterPool(candidates, surge, 'BOSS').map(({ id }) => id)).not.toContain(145);
	});

	it('fills event nodes with the species that belong to no gym type', () => {
		const pool = filterEncounterPool(candidates, brock, 'EVENT');

		expect(pool.map(({ id }) => id)).toEqual(expect.arrayContaining([16, 19, 10]));
		expect(pool.every(({ types }) => !(types as string[]).some((type) =>
			GYMS.some((gym) => gym.type === type)))).toBe(true);
		expect(pool.some(({ rarity }) => rarity === 'EPIC')).toBe(false);
	});

	it('draws only species from the allowed pool, favoring common ones', () => {
		const pool = new Set(filterEncounterPool(candidates, erika, 'BATTLE').map(({ id }) => id));
		const draws = Array.from({ length: 2000 }, () => pickEncounterSpecies(candidates, erika, 'BATTLE')!);
		const rarityOf = new Map(candidates.map(({ id, rarity }) => [id, rarity]));
		const commons = draws.filter((id) => rarityOf.get(id) === 'COMMON').length;
		const epics = draws.filter((id) => rarityOf.get(id) === 'EPIC').length;

		expect(draws.every((id) => pool.has(id))).toBe(true);
		expect(commons).toBeGreaterThan(epics);
	});

	it('keeps every capture window inside 1-100% and narrower for rarer species', () => {
		const order = ['COMMON', 'RARE', 'SUPER_RARE', 'EPIC', 'MYTHICAL', 'LEGENDARY'] as const;
		for (const [index, rarity] of order.entries()) {
			const { min, max } = RARITY_RULES[rarity].captureChance;
			expect(min).toBeGreaterThanOrEqual(1);
			expect(max).toBeLessThanOrEqual(100);
			expect(min).toBeLessThanOrEqual(max);
			if (index > 0) {
				expect(max).toBeLessThanOrEqual(RARITY_RULES[order[index - 1]].captureChance.max);
			}
		}
	});
});
