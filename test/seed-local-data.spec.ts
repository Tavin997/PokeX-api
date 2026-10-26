const { loadPokemonSeedData } = require('../prisma/pokemon-seed-data.js');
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
  pokemon: Array<{ id: number; name: string }>;
  moves: SeedMove[];
};

describe('pokemon seed dataset', () => {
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
});
