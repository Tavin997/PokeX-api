const { loadPokemonSeedData } = require('../prisma/pokemon-seed-data.js');

describe('pokemon seed dataset', () => {
  it('should load a local first-generation dataset with pokemon and moves', () => {
    const data = loadPokemonSeedData();

    expect(Array.isArray(data.pokemon)).toBe(true);
    expect(data.pokemon.length).toBeGreaterThan(0);

    // @ts-ignore
    const bulbasaur = data.pokemon.find((pokemon) => pokemon.id === 1);
    expect(bulbasaur).toBeDefined();
    expect(bulbasaur?.name).toBe('bulbasaur');
    expect(Array.isArray(bulbasaur?.types)).toBe(true);
    expect(Array.isArray(bulbasaur?.stats)).toBe(true);
    expect(Array.isArray(bulbasaur?.moves)).toBe(true);
    expect(data.moves.length).toBeGreaterThan(0);
  });
});
