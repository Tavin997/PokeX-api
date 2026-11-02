const { PrismaClient } = require('@prisma/client');
const { loadPokemonSeedData } = require('./pokemon-seed-data.js');
const { loadPokemonEvolutionLinks } = require('./pokemon-evolution-data.js');
const pokemonMoveSelections = require('./pokemon-gen1-selected-moves.json');
const pokemonRarities = require('./pokemon-gen1-rarities.json');

const prisma = new PrismaClient();
const FIRST_GENERATION_SIZE = 151;
const RARITIES = ['COMMON', 'RARE', 'SUPER_RARE', 'EPIC', 'MYTHICAL', 'LEGENDARY'];

async function seed() {
	const seedData = loadPokemonSeedData();
	const evolutionLinks = loadPokemonEvolutionLinks(seedData.pokemon.slice(0, FIRST_GENERATION_SIZE));
	const selectionsByPokemonId = new Map(
		pokemonMoveSelections.map(({ pokemonId, moveIds }) => [pokemonId, moveIds]),
	);

	if (selectionsByPokemonId.size !== FIRST_GENERATION_SIZE) {
		throw new Error(`Esperadas seleções de movimentos para ${FIRST_GENERATION_SIZE} Pokémon`);
	}
	const rarityByPokemonId = new Map(pokemonRarities.map(({ pokemonId, rarity }) => [pokemonId, rarity]));
	if (
		rarityByPokemonId.size !== FIRST_GENERATION_SIZE ||
		[...rarityByPokemonId.values()].some((rarity) => !RARITIES.includes(rarity))
	) {
		throw new Error(`Esperada uma raridade válida para cada um dos ${FIRST_GENERATION_SIZE} Pokémon`);
	}

	const pokemonIds = seedData.pokemon
		.slice(0, FIRST_GENERATION_SIZE)
		.map(({ id }) => id);
	const expectedMoveLinks = [...selectionsByPokemonId.values()]
		.reduce((total, moveIds) => total + moveIds.length, 0);
	const [
		existingPokemonCount,
		existingBaseExperiences,
		existingMoveLinkCount,
		existingEvolutionLinks,
	] = await Promise.all([
		prisma.pokemon.count({ where: { id: { in: pokemonIds } } }),
		prisma.pokemon.findMany({
			where: { id: { in: pokemonIds } },
			select: { id: true, baseExperience: true, rarity: true },
		}),
		prisma.pokemonMove.count({ where: { pokemonId: { in: pokemonIds } } }),
		prisma.pokemonEvolution.findMany({
			where: { fromPokemonId: { in: pokemonIds } },
			select: { fromPokemonId: true, toPokemonId: true },
		}),
	]);
	const expectedBaseExperiences = seedData.pokemon
		.slice(0, FIRST_GENERATION_SIZE)
		.map(({ id, baseExperience }) => `${id}:${baseExperience}:${rarityByPokemonId.get(id)}`)
		.sort();
	const actualBaseExperiences = existingBaseExperiences
		.map(({ id, baseExperience, rarity }) => `${id}:${baseExperience}:${rarity}`)
		.sort();
	const expectedEvolutionKeys = evolutionLinks
		.map(({ fromPokemonId, toPokemonId }) => `${fromPokemonId}:${toPokemonId}`)
		.sort();
	const existingEvolutionKeys = existingEvolutionLinks
		.map(({ fromPokemonId, toPokemonId }) => `${fromPokemonId}:${toPokemonId}`)
		.sort();

	if (
		existingPokemonCount === FIRST_GENERATION_SIZE &&
		JSON.stringify(actualBaseExperiences) === JSON.stringify(expectedBaseExperiences) &&
		existingMoveLinkCount === expectedMoveLinks &&
		JSON.stringify(existingEvolutionKeys) === JSON.stringify(expectedEvolutionKeys)
	) {
		console.log('Seed da primeira geração já está completo; nenhuma alteração necessária.');
		return;
	}

	for (const pokemon of seedData.pokemon.slice(0, FIRST_GENERATION_SIZE)) {
		const moveIds = selectionsByPokemonId.get(pokemon.id);
		if (!moveIds || moveIds.length !== 6 || new Set(moveIds).size !== 6) {
			throw new Error(`Esperados seis movimentos distintos para o Pokémon ${pokemon.name}`);
		}

		await prisma.pokemon.upsert({
			where: { id: pokemon.id },
			create: {
				id: pokemon.id,
				name: pokemon.name,
				baseExperience: pokemon.baseExperience,
				rarity: rarityByPokemonId.get(pokemon.id),
				frontSpriteUrl: pokemon.frontSpriteUrl,
				backSpriteUrl: pokemon.backSpriteUrl,
				types: pokemon.types,
				stats: pokemon.stats,
			},
			update: {
				name: pokemon.name,
				baseExperience: pokemon.baseExperience,
				rarity: rarityByPokemonId.get(pokemon.id),
				frontSpriteUrl: pokemon.frontSpriteUrl,
				backSpriteUrl: pokemon.backSpriteUrl,
				types: pokemon.types,
				stats: pokemon.stats,
			},
		});

		for (const moveId of moveIds) {
			const move = seedData.moves.find((candidate) => candidate.id === moveId);

			if (!move) {
				throw new Error(`Golpe não encontrado para o Pokémon ${pokemon.name}: ${moveId}`);
			}

			await prisma.move.upsert({
				where: { id: move.id },
				create: {
					id: move.id,
					name: move.name,
					power: move.power,
					accuracy: move.accuracy,
					pp: move.pp,
					type: move.type,
					damageClass: move.damageClass,
				},
				update: {
					name: move.name,
					power: move.power,
					accuracy: move.accuracy,
					pp: move.pp,
					type: move.type,
					damageClass: move.damageClass,
				},
			});

			await prisma.pokemonMove.upsert({
				where: {
					pokemonId_moveId: { pokemonId: pokemon.id, moveId: move.id },
				},
				create: {
					pokemonId: pokemon.id,
					moveId: move.id,
					versionGroupDetails: [],
				},
				update: {
					versionGroupDetails: [],
				},
			});
		}

		await prisma.pokemonMove.deleteMany({
			where: {
				pokemonId: pokemon.id,
				moveId: { notIn: moveIds },
			},
		});

		console.log(
			`Pokémon ${pokemon.id}/${FIRST_GENERATION_SIZE} armazenado: ${pokemon.name} (${moveIds.length} golpes)`,
		);
	}

	await prisma.$transaction([
		prisma.pokemonEvolution.deleteMany({
			where: { fromPokemonId: { in: pokemonIds } },
		}),
		prisma.pokemonEvolution.createMany({ data: evolutionLinks }),
	]);
	console.log(`${evolutionLinks.length} relações de evolução sincronizadas.`);
}

seed()
	.catch((error) => {
		console.error('Falha ao importar a primeira geração:', error);
		process.exitCode = 1;
	})
	.finally(async () => {
		await prisma.$disconnect();
	});