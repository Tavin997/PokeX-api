const { loadPokemonSeedData } = require('../prisma/pokemon-seed-data.js');
const { loadPokemonEvolutionLinks } = require('../prisma/pokemon-evolution-data.js');
const pokemonEvolutionChains = require('../evolucoes_pokemon_geracao_1.json') as {
  chains: number[][];
};
const fireRedMoves = require('../prisma/firered-moves.json') as SeedMove[];
const fireRedLearnsets = require('../prisma/firered-learnsets.json') as Array<{
  pokemonId: number;
  levelUp: Array<{ level: number; moveId: number }>;
  machines: number[];
}>;
const fireRedItems = require('../prisma/firered-items.json') as Array<{
  id: number;
  name: string;
  category: string;
  price: number;
  effect: { kind: string; moveId?: number };
}>;

type SeedMove = {
  id: number;
  name: string;
  power: number | null;
  accuracy: number | null;
  pp: number;
  type: string;
  damageClass: string;
  effect: Record<string, unknown>;
};

type SeedData = {
  pokemon: Array<{ id: number; name: string; baseExperience: number }>;
};

describe('pokemon seed dataset', () => {
  it('should include base experience for every first-generation species', () => {
    const data = loadPokemonSeedData() as SeedData;

    expect(data.pokemon).toHaveLength(151);
    for (const pokemon of data.pokemon) {
      expect(Number.isInteger(pokemon.baseExperience)).toBe(true);
      expect(pokemon.baseExperience).toBeGreaterThan(0);
    }

    expect(data.pokemon.find(({ id }) => id === 16)?.baseExperience).toBe(50);
    expect(data.pokemon.find(({ id }) => id === 113)?.baseExperience).toBe(395);
  });

  it('should define valid evolution links using first-generation Pokémon IDs', () => {
    const data = loadPokemonSeedData() as SeedData;
    const links = loadPokemonEvolutionLinks(data.pokemon) as Array<{
      fromPokemonId: number;
      toPokemonId: number;
    }>;
    const pokemonIds = new Set(data.pokemon.map(({ id }) => id));

    expect(pokemonEvolutionChains.chains.length).toBeGreaterThan(0);
    expect(links.length).toBeGreaterThan(0);
    expect(new Set(links.map(({ fromPokemonId, toPokemonId }) =>
      `${fromPokemonId}:${toPokemonId}`,
    )).size).toBe(links.length);

    for (const chain of pokemonEvolutionChains.chains) {
      expect(chain.length).toBeGreaterThanOrEqual(2);
      expect(chain.every((pokemonId) => pokemonIds.has(pokemonId))).toBe(true);
    }

    expect(links).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromPokemonId: 1, toPokemonId: 2 }),
      expect.objectContaining({ fromPokemonId: 2, toPokemonId: 3 }),
      expect.objectContaining({ fromPokemonId: 133, toPokemonId: 134 }),
      expect.objectContaining({ fromPokemonId: 133, toPokemonId: 135 }),
      expect.objectContaining({ fromPokemonId: 133, toPokemonId: 136 }),
    ]));
  });

  it('should give every first-generation Pokémon its FireRed moves by level and TM/HM', () => {
    const movesById = new Map(fireRedMoves.map((move) => [move.id, move]));

    expect(fireRedLearnsets).toHaveLength(151);
    for (const { pokemonId, levelUp, machines } of fireRedLearnsets) {
      expect(pokemonId).toBeGreaterThanOrEqual(1);
      expect(levelUp.length).toBeGreaterThan(0);
      for (const moveId of [...levelUp.map((entry) => entry.moveId), ...machines]) {
        const move = movesById.get(moveId);
        expect(move).toEqual(expect.objectContaining({
          name: expect.any(String),
          type: expect.any(String),
          damageClass: expect.any(String),
          pp: expect.any(Number),
          effect: expect.any(Object),
        }));
        expect(move?.power === null || typeof move?.power === 'number').toBe(true);
        expect(move?.accuracy === null || typeof move?.accuracy === 'number').toBe(true);
      }
    }
    // Bulbasaur starts with Tackle and learns Growl at 4; Magikarp only splashes until 15.
    expect(fireRedLearnsets[0].levelUp.slice(0, 2)).toEqual([{ level: 1, moveId: 33 }, { level: 4, moveId: 45 }]);
    expect(fireRedLearnsets[128].levelUp[0]).toEqual({ level: 1, moveId: 150 });
  });

  it('should keep FireRed items with a price and an effect, the strongest costing more', () => {
    const byName = new Map(fireRedItems.map((item) => [item.name, item]));
    const moveIds = new Set(fireRedMoves.map(({ id }) => id));

    expect(new Set(fireRedItems.map(({ id }) => id)).size).toBe(fireRedItems.length);
    for (const item of fireRedItems) {
      expect(item.price).toBeGreaterThan(0);
      expect(typeof item.effect.kind).toBe('string');
      if (item.effect.kind === 'TEACH_MOVE') {
        expect(moveIds.has(item.effect.moveId as number)).toBe(true);
      }
    }
    expect(fireRedItems.filter(({ category }) => category === 'MACHINE')).toHaveLength(57);
    expect(byName.get('master-ball')!.price).toBeGreaterThan(byName.get('ultra-ball')!.price);
    expect(byName.get('ultra-ball')!.price).toBeGreaterThan(byName.get('poke-ball')!.price);
    expect(byName.get('full-restore')!.price).toBeGreaterThan(byName.get('potion')!.price * 10);
  });

  it('should evolve the stone species only with their stone', () => {
    const data = loadPokemonSeedData() as SeedData;
    const links = loadPokemonEvolutionLinks(data.pokemon) as Array<{
      fromPokemonId: number;
      toPokemonId: number;
      itemName: string | null;
    }>;
    const itemNames = new Set(fireRedItems.map(({ name }) => name));

    expect(links.filter(({ itemName }) => itemName !== null).every(({ itemName }) => itemNames.has(itemName!))).toBe(true);
    expect(links.filter(({ fromPokemonId }) => fromPokemonId === 133).map(({ itemName }) => itemName).sort())
      .toEqual(['fire-stone', 'thunder-stone', 'water-stone']);
    expect(links.find(({ fromPokemonId }) => fromPokemonId === 1)?.itemName).toBeNull();
  });

  it('should give every first-generation species one valid rarity, with fixed legendaries and Mew', () => {
    const rarities = require('../prisma/pokemon-gen1-rarities.json') as Array<{ pokemonId: number; rarity: string }>;
    const valid = ['COMMON', 'RARE', 'SUPER_RARE', 'EPIC', 'MYTHICAL', 'LEGENDARY'];

    expect(new Set(rarities.map(({ pokemonId }) => pokemonId)).size).toBe(151);
    expect(rarities.every(({ rarity }) => valid.includes(rarity))).toBe(true);
    expect(rarities.filter(({ rarity }) => rarity === 'LEGENDARY').map(({ pokemonId }) => pokemonId).sort())
      .toEqual([144, 145, 146, 150]);
    expect(rarities.filter(({ rarity }) => rarity === 'MYTHICAL').map(({ pokemonId }) => pokemonId)).toEqual([151]);
  });
});
