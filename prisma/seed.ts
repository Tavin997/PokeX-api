import { Prisma, PrismaClient } from '@prisma/client';
const { loadPokemonSeedData } = require('./pokemon-seed-data.js');
const pokemonMoveSelections = require('./pokemon-gen1-selected-moves.json') as Array<{
	pokemonId: number;
	moveIds: number[];
}>;

type PokemonSeedData = {
	pokemon: Array<{
		id: number;
		name: string;
		frontSpriteUrl: string | null;
		backSpriteUrl: string | null;
		types: Prisma.InputJsonValue;
		stats: Prisma.InputJsonValue;
	}>;
	moves: Array<{
		id: number;
		name: string;
		power: number | null;
		accuracy: number | null;
		pp: number;
		type: string;
		damageClass: string;
	}>;
};

const prisma = new PrismaClient();
const FIRST_GENERATION_SIZE = 151;

async function seed(): Promise<void> {
	const seedData = loadPokemonSeedData() as PokemonSeedData;
	const selectionsByPokemonId = new Map(
		pokemonMoveSelections.map(({ pokemonId, moveIds }) => [pokemonId, moveIds]),
	);

	if (selectionsByPokemonId.size !== FIRST_GENERATION_SIZE) {
		throw new Error(`Esperadas seleções de movimentos para ${FIRST_GENERATION_SIZE} Pokémon`);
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
}

seed()
	.catch((error: unknown) => {
		console.error('Falha ao importar a primeira geração:', error);
		process.exitCode = 1;
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
