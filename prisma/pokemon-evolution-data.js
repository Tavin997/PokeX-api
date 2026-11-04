const evolutionData = require('../evolucoes_pokemon_geracao_1.json');

function loadPokemonEvolutionLinks(pokemon) {
	const pokemonIds = new Set(pokemon.map(({ id }) => id));
	const links = evolutionData.chains.flatMap((chain) => {
		if (!Array.isArray(chain) || chain.length < 2 || new Set(chain).size !== chain.length) {
			throw new Error('Cada cadeia de evolução deve conter ao menos dois Pokémon distintos');
		}

		for (const pokemonId of chain) {
			if (!Number.isInteger(pokemonId) || !pokemonIds.has(pokemonId)) {
				throw new Error(`Pokémon inexistente na cadeia de evolução: ${pokemonId}`);
			}
		}

		return chain.slice(1).map((toPokemonId, index) => ({
			fromPokemonId: chain[index],
			toPokemonId,
		}));
	});

	const uniqueLinks = new Set(
		links.map(({ fromPokemonId, toPokemonId }) => `${fromPokemonId}:${toPokemonId}`),
	);
	if (uniqueLinks.size !== links.length) {
		throw new Error('A base de evoluções contém relações duplicadas');
	}

	// Evolutions by stone: `itemName` is the stone (null for the evolutions by level).
	const stones = new Map((evolutionData.stones ?? []).map(({ fromPokemonId, toPokemonId, item }) => {
		if (!uniqueLinks.has(`${fromPokemonId}:${toPokemonId}`) || typeof item !== 'string') {
			throw new Error(`Evolução por pedra fora das cadeias: ${fromPokemonId} -> ${toPokemonId}`);
		}
		return [`${fromPokemonId}:${toPokemonId}`, item];
	}));

	return links.map((link) => ({
		...link,
		itemName: stones.get(`${link.fromPokemonId}:${link.toPokemonId}`) ?? null,
	}));
}

module.exports = {
	loadPokemonEvolutionLinks,
};
