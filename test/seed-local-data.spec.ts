const { loadPokemonSeedData } = require('../prisma/pokemon-seed-data.js');
const { loadPokemonEvolutionLinks } = require('../prisma/pokemon-evolution-data.js');
const pokemonEvolutionChains = require('../evolucoes_pokemon_geracao_1.json') as {
  chains: number[][];
};
const pokemonMoveSelections = require('../prisma/pokemon-gen1-selected-moves.json') as Array<{
  pokemonId: number;
  moveIds: number[];
}>;

type SeedMove = {
  id: number;
  name: string;
  power: number | null;
  accuracy: number | null;
  pp: number;
  type: string;
  damageClass: string;
};

type SeedData = {
  pokemon: Array<{ id: number; name: string; baseExperience: number }>;
  moves: SeedMove[];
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
      { fromPokemonId: 1, toPokemonId: 2 },
      { fromPokemonId: 2, toPokemonId: 3 },
      { fromPokemonId: 133, toPokemonId: 134 },
      { fromPokemonId: 133, toPokemonId: 135 },
      { fromPokemonId: 133, toPokemonId: 136 },
    ]));
  });

  it('should load six valid moves for each first-generation Pokémon', () => {
    const data = loadPokemonSeedData() as SeedData;

    expect(Array.isArray(data.pokemon)).toBe(true);
    expect(data.pokemon).toHaveLength(151);
    expect(data.moves.length).toBeGreaterThan(0);
    expect(pokemonMoveSelections).toHaveLength(151);

    const movesById = new Map(data.moves.map((move) => [move.id, move]));

    for (const { pokemonId, moveIds } of pokemonMoveSelections) {
      expect(data.pokemon.some((pokemon) => pokemon.id === pokemonId)).toBe(true);
      expect(moveIds).toHaveLength(6);
      expect(new Set(moveIds).size).toBe(6);

      for (const moveId of moveIds) {
        const move = movesById.get(moveId);

        expect(move).toEqual(expect.objectContaining({
          name: expect.any(String),
          type: expect.any(String),
          damageClass: expect.any(String),
          pp: expect.any(Number),
        }));
        expect(move?.power === null || typeof move?.power === 'number').toBe(true);
        expect(move?.accuracy === null || typeof move?.accuracy === 'number').toBe(true);
      }
    }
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
