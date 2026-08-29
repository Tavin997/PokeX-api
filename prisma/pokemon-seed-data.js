const pokemonSeedData = require('./pokemon-seed-data.json');

function loadPokemonSeedData() {
  return pokemonSeedData;
}

module.exports = {
  loadPokemonSeedData,
};
