const { PrismaClient } = require('@prisma/client');
const { loadPokemonSeedData } = require('./pokemon-seed-data.js');
const { loadPokemonEvolutionLinks } = require('./pokemon-evolution-data.js');
const pokemonRarities = require('./pokemon-gen1-rarities.json');
const moves = require('./firered-moves.json');
const learnsets = require('./firered-learnsets.json');
const items = require('./firered-items.json');
const gameUpdates = require('./game-updates.json');

const prisma = new PrismaClient();
const FIRST_GENERATION_SIZE = 151;
const RARITIES = ['COMMON', 'RARE', 'SUPER_RARE', 'EPIC', 'MYTHICAL', 'LEGENDARY'];
const MAX_MOVES = 4;

// Same rule as pokemon/domain/entities/pokemon-moves.ts: every level-up move up to the level is
// known, and the last four learned are the ones in use.
function defaultMoveSet(levelUp, level) {
	const knownMoveIds = [];
	for (const entry of levelUp) {
		if (entry.level <= level && !knownMoveIds.includes(entry.moveId)) {
			knownMoveIds.push(entry.moveId);
		}
	}
	return { knownMoveIds, moveIds: knownMoveIds.slice(-MAX_MOVES) };
}

function validate(seedData, evolutionLinks) {
	const rarityByPokemonId = new Map(pokemonRarities.map(({ pokemonId, rarity }) => [pokemonId, rarity]));
	if (
		rarityByPokemonId.size !== FIRST_GENERATION_SIZE ||
		[...rarityByPokemonId.values()].some((rarity) => !RARITIES.includes(rarity))
	) {
		throw new Error(`Esperada uma raridade válida para cada um dos ${FIRST_GENERATION_SIZE} Pokémon`);
	}
	const moveIds = new Set(moves.map(({ id }) => id));
	if (learnsets.length !== FIRST_GENERATION_SIZE) {
		throw new Error(`Esperados golpes do FireRed para ${FIRST_GENERATION_SIZE} Pokémon`);
	}
	for (const { pokemonId, levelUp, machines } of learnsets) {
		if (levelUp.length === 0 || ![...levelUp.map(({ moveId }) => moveId), ...machines].every((id) => moveIds.has(id))) {
			throw new Error(`Golpes inválidos para o Pokémon ${pokemonId}`);
		}
	}
	const itemNames = new Set(items.map(({ name }) => name));
	for (const link of evolutionLinks) {
		if (link.itemName && !itemNames.has(link.itemName)) {
			throw new Error(`Pedra de evolução desconhecida: ${link.itemName}`);
		}
	}
	for (const item of items) {
		if (item.effect.kind === 'TEACH_MOVE' && !moveIds.has(item.effect.moveId)) {
			throw new Error(`A ${item.name} ensina um golpe desconhecido`);
		}
	}
	return rarityByPokemonId;
}

// JSONB does not keep the key order, so objects are compared with sorted keys.
function canonical(value) {
	if (Array.isArray(value)) {
		return value.map(canonical);
	}
	if (value && typeof value === 'object') {
		return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
	}
	return value;
}

// What the database should hold, in a comparable form: the seed only writes when it differs.
function signature(parts) {
	return JSON.stringify(canonical(parts));
}

async function currentSignature(pokemonIds) {
	const [pokemon, storedMoves, learnsetCount, storedItems, evolutions] = await Promise.all([
		prisma.pokemon.findMany({ where: { id: { in: pokemonIds } }, select: { id: true, baseExperience: true, rarity: true }, orderBy: { id: 'asc' } }),
		prisma.move.findMany({ select: { id: true, name: true, power: true, accuracy: true, pp: true, type: true, damageClass: true, effect: true }, orderBy: { id: 'asc' } }),
		prisma.pokemonLearnset.count(),
		prisma.item.findMany({ select: { id: true, name: true, displayName: true, category: true, price: true, description: true, spriteUrl: true, effect: true }, orderBy: { id: 'asc' } }),
		prisma.pokemonEvolution.findMany({ select: { fromPokemonId: true, toPokemonId: true, itemId: true }, orderBy: [{ fromPokemonId: 'asc' }, { toPokemonId: 'asc' }] }),
	]);
	return signature({ pokemon, moves: storedMoves, learnsetCount, items: storedItems, evolutions });
}

function expectedSignature(seedData, rarityByPokemonId, evolutionLinks, itemIdByName) {
	return signature({
		pokemon: seedData.map(({ id, baseExperience }) => ({ id, baseExperience, rarity: rarityByPokemonId.get(id) })),
		moves: [...moves].sort((a, b) => a.id - b.id).map(({ id, name, power, accuracy, pp, type, damageClass, effect }) =>
			({ id, name, power, accuracy, pp, type, damageClass, effect })),
		learnsetCount: learnsets.reduce((total, { levelUp, machines }) => total + levelUp.length + machines.length, 0),
		items: [...items].sort((a, b) => a.id - b.id).map(({ id, name, displayName, category, price, description, spriteUrl, effect }) =>
			({ id, name, displayName, category, price, description, spriteUrl, effect })),
		evolutions: [...evolutionLinks]
			.sort((a, b) => a.fromPokemonId - b.fromPokemonId || a.toPokemonId - b.toPokemonId)
			.map(({ fromPokemonId, toPokemonId, itemName }) => ({ fromPokemonId, toPokemonId, itemId: itemName ? itemIdByName.get(itemName) : null })),
	});
}

// Pokémon created before moves were learned get the moves of their species and level.
async function backfillUserMoves() {
	const levelUpByPokemonId = new Map(learnsets.map(({ pokemonId, levelUp }) => [pokemonId, levelUp]));
	const pending = await prisma.userPokemon.findMany({
		where: { moveIds: { isEmpty: true } },
		select: { id: true, pokemonId: true, level: true },
	});
	for (const pokemon of pending) {
		await prisma.userPokemon.update({
			where: { id: pokemon.id },
			data: defaultMoveSet(levelUpByPokemonId.get(pokemon.pokemonId) ?? [], pokemon.level),
		});
	}
	if (pending.length > 0) {
		console.log(`Golpes definidos para ${pending.length} Pokémon de treinadores.`);
	}
}

const GAME_UPDATE_CHANGE_TYPES = ['NEW', 'IMPROVEMENT', 'FIX'];

// The "Novidades" panel: the table always mirrors prisma/game-updates.json (versions removed from the
// file are removed here; the ids of the others stay, since clients page with them).
async function syncGameUpdates() {
	const versions = new Set();
	for (const update of gameUpdates) {
		const valid = typeof update.version === 'string' && !versions.has(update.version) &&
			/^\d{4}-\d{2}-\d{2}$/.test(update.date) && !Number.isNaN(Date.parse(update.date)) &&
			typeof update.title === 'string' && typeof update.summary === 'string' &&
			Array.isArray(update.changes) && update.changes.length > 0 &&
			update.changes.every(({ type, text }) => GAME_UPDATE_CHANGE_TYPES.includes(type) && typeof text === 'string' && text.length > 0);
		if (!valid) {
			throw new Error(`Novidade inválida em game-updates.json: ${update.version}`);
		}
		versions.add(update.version);
	}
	await prisma.$transaction([
		prisma.gameUpdate.deleteMany({ where: { version: { notIn: [...versions] } } }),
		...gameUpdates.map(({ version, date, title, summary, changes }) => {
			const data = { title, summary, changes, publishedAt: new Date(`${date}T00:00:00.000Z`) };
			return prisma.gameUpdate.upsert({ where: { version }, create: { version, ...data }, update: data });
		}),
	]);
	console.log(`${gameUpdates.length} novidades sincronizadas.`);
}

async function seed() {
	const seedData = loadPokemonSeedData().pokemon.slice(0, FIRST_GENERATION_SIZE);
	const evolutionLinks = loadPokemonEvolutionLinks(seedData);
	const rarityByPokemonId = validate(seedData, evolutionLinks);
	const itemIdByName = new Map(items.map(({ id, name }) => [name, id]));
	const pokemonIds = seedData.map(({ id }) => id);

	if (await currentSignature(pokemonIds) === expectedSignature(seedData, rarityByPokemonId, evolutionLinks, itemIdByName)) {
		console.log('Seed do FireRed já está completo; nenhuma alteração necessária.');
		await backfillUserMoves();
		await syncGameUpdates();
		return;
	}

	for (const move of moves) {
		const data = {
			name: move.name,
			power: move.power,
			accuracy: move.accuracy,
			pp: move.pp,
			type: move.type,
			damageClass: move.damageClass,
			effect: move.effect,
		};
		await prisma.move.upsert({ where: { id: move.id }, create: { id: move.id, ...data }, update: data });
	}
	console.log(`${moves.length} golpes do FireRed armazenados.`);

	for (const pokemon of seedData) {
		const data = {
			name: pokemon.name,
			baseExperience: pokemon.baseExperience,
			rarity: rarityByPokemonId.get(pokemon.id),
			frontSpriteUrl: pokemon.frontSpriteUrl,
			backSpriteUrl: pokemon.backSpriteUrl,
			types: pokemon.types,
			stats: pokemon.stats,
		};
		await prisma.pokemon.upsert({ where: { id: pokemon.id }, create: { id: pokemon.id, ...data }, update: data });
	}
	console.log(`${seedData.length} Pokémon armazenados.`);

	await prisma.$transaction([
		prisma.pokemonLearnset.deleteMany({}),
		prisma.pokemonLearnset.createMany({
			data: learnsets.flatMap(({ pokemonId, levelUp, machines }) => [
				...levelUp.map(({ level, moveId }) => ({ pokemonId, moveId, method: 'LEVEL_UP', level })),
				...machines.map((moveId) => ({ pokemonId, moveId, method: 'MACHINE', level: 0 })),
			]),
			skipDuplicates: true,
		}),
	]);
	console.log('Golpes por nível e por TM/HM sincronizados.');

	for (const item of items) {
		const data = {
			name: item.name,
			displayName: item.displayName,
			category: item.category,
			price: item.price,
			description: item.description,
			spriteUrl: item.spriteUrl,
			effect: item.effect,
		};
		await prisma.item.upsert({ where: { id: item.id }, create: { id: item.id, ...data }, update: data });
	}
	console.log(`${items.length} itens armazenados.`);

	await prisma.$transaction([
		prisma.pokemonEvolution.deleteMany({ where: { fromPokemonId: { in: pokemonIds } } }),
		prisma.pokemonEvolution.createMany({
			data: evolutionLinks.map(({ fromPokemonId, toPokemonId, itemName }) => ({
				fromPokemonId,
				toPokemonId,
				itemId: itemName ? itemIdByName.get(itemName) : null,
			})),
		}),
	]);
	console.log(`${evolutionLinks.length} relações de evolução sincronizadas.`);

	await backfillUserMoves();
	await syncGameUpdates();
}

seed()
	.catch((error) => {
		console.error('Falha ao importar os dados do FireRed:', error);
		process.exitCode = 1;
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
