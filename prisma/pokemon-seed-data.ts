import pokemonSeedDataJson from './pokemon-seed-data.json';

export type SeedPokemonMoveRef = {
  moveId: number;
};

export type SeedPokemon = {
  id: number;
  name: string;
  baseExperience: number;
  frontSpriteUrl: string | null;
  backSpriteUrl: string | null;
  types: string[];
  stats: Array<{
    name: string;
    baseStat: number;
  }>;
  moves: SeedPokemonMoveRef[];
};

export type SeedMove = {
  id: number;
  name: string;
  power: number | null;
  accuracy: number | null;
  pp: number | null;
  type: string;
  damageClass: string;
};

export type PokemonSeedData = {
  pokemon: SeedPokemon[];
  moves: SeedMove[];
};

export function loadPokemonSeedData(): PokemonSeedData {
  return pokemonSeedDataJson as PokemonSeedData;
}
