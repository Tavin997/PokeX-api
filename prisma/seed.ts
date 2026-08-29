import { PrismaClient } from '@prisma/client';
const { loadPokemonSeedData } = require('./pokemon-seed-data.js');

const prisma = new PrismaClient();
const FIRST_GENERATION_SIZE = 151;

async function seed(): Promise<void> {
	const seedData = loadPokemonSeedData();

	for (const pokemon of seedData.pokemon.slice(0, FIRST_GENERATION_SIZE)) {
		await prisma.pokemon.upsert({
			where: { id: pokemon.id },
			create: {
				id: pokemon.id,
				name: pokemon.name,
				frontSpriteUrl: pokemon.frontSpriteUrl,
				backSpriteUrl: pokemon.backSpriteUrl,
				types: pokemon.types,
				stats: pokemon.stats,
			},
			update: {
				name: pokemon.name,
				frontSpriteUrl: pokemon.frontSpriteUrl,
				backSpriteUrl: pokemon.backSpriteUrl,
				types: pokemon.types,
				stats: pokemon.stats,
			},
		});

		for (const pokemonMove of pokemon.moves) {
			const move = seedData.moves.find((candidate) => candidate.id === pokemonMove.moveId);

			if (!move) {
				throw new Error(`Golpe não encontrado para o Pokémon ${pokemon.name}: ${pokemonMove.moveId}`);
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

		console.log(
			`Pokémon ${pokemon.id}/${FIRST_GENERATION_SIZE} armazenado: ${pokemon.name} (${pokemon.moves.length} golpes)`,
		);
	}
}

seed()
	.catch((error: unknown) => {
		console.error('Falha ao importar a primeira geração:', error);
		process.exitCode = 1;
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
