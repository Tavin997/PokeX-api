import { Prisma, UserPokemon } from '@prisma/client';
import { pokemonStats } from '../../battles/domain/battle-stats';
import { calculateLevelFromExperience } from '../../users/domain/entities/pokemon-experience';
import {
	EvolutionLink,
	resolveEvolutions,
	rollEvolutionLevels,
} from '../domain/entities/pokemon-evolution';
import { defaultMoveSet, learnMoves, LevelUpMove, movesLearnedBetween, MoveSet } from '../domain/entities/pokemon-moves';
import { EvolvedSpecies, LearnedMoveEvent, PokemonEvolutionEvent, PokemonProgress } from '../domain/entities/pokemon-progress';

// Database steps shared by everything that makes a trainer's Pokémon grow (campaign battles,
// captures, shop perks and items). They run inside the caller's transaction.

type Transaction = Prisma.TransactionClient;
export type PokemonWithSpeciesStats = UserPokemon & { pokemon: { stats: Prisma.JsonValue } };

const evolvedSpeciesSelect = {
	id: true,
	name: true,
	frontSpriteUrl: true,
	backSpriteUrl: true,
	types: true,
	stats: true,
} as const;

export function findEvolutionLinks(transaction: Transaction): Promise<EvolutionLink[]> {
	return transaction.pokemonEvolution.findMany({ select: { fromPokemonId: true, toPokemonId: true, itemId: true } });
}

export async function findLevelUpMoves(transaction: Transaction, pokemonIds: number[]): Promise<Map<number, LevelUpMove[]>> {
	const rows = await transaction.pokemonLearnset.findMany({
		where: { pokemonId: { in: pokemonIds }, method: 'LEVEL_UP' },
		select: { pokemonId: true, moveId: true, level: true },
		orderBy: [{ level: 'asc' }, { moveId: 'asc' }],
	});
	const byPokemon = new Map<number, LevelUpMove[]>(pokemonIds.map((id) => [id, []]));
	for (const { pokemonId, moveId, level } of rows) {
		byPokemon.get(pokemonId)?.push({ moveId, level });
	}
	return byPokemon;
}

// Registers each reached species as caught and describes the steps; `stats` are the final
// species' base stats (null when the Pokémon did not evolve).
export async function recordEvolutions(
	transaction: Transaction,
	userId: string,
	fromPokemonId: number,
	reached: number[],
): Promise<{ steps: Array<{ from: EvolvedSpecies; to: EvolvedSpecies }>; stats: unknown }> {
	if (reached.length === 0) {
		return { steps: [], stats: null };
	}
	const species = await transaction.pokemon.findMany({
		where: { id: { in: [fromPokemonId, ...reached] } },
		select: evolvedSpeciesSelect,
	});
	const byId = new Map(species.map(({ stats: _stats, ...entry }) => [entry.id, entry]));
	for (const pokemonId of reached) {
		await transaction.pokedexEntry.upsert({
			where: { userId_pokemonId: { userId, pokemonId } },
			create: { userId, pokemonId, seen: true, caught: true },
			update: { seen: true, caught: true },
		});
	}
	const finalId = reached[reached.length - 1];
	return {
		steps: reached.map((toId, index) => {
			const from = byId.get(index === 0 ? fromPokemonId : reached[index - 1]);
			const to = byId.get(toId);
			if (!from || !to) {
				throw new Error('Os dados da evolução não foram encontrados');
			}
			return { from, to };
		}),
		stats: species.find(({ id }) => id === finalId)?.stats ?? null,
	};
}

async function learnedMoveEvents(
	transaction: Transaction,
	userPokemonId: string,
	learned: Array<{ moveId: number; equipped: boolean }>,
): Promise<LearnedMoveEvent[]> {
	if (learned.length === 0) {
		return [];
	}
	const moves = await transaction.move.findMany({
		where: { id: { in: learned.map(({ moveId }) => moveId) } },
		select: { id: true, name: true },
	});
	const names = new Map(moves.map(({ id, name }) => [id, name]));
	return learned.map(({ moveId, equipped }) => ({ userPokemonId, moveId, moveName: names.get(moveId) ?? String(moveId), equipped }));
}

function currentMoveSet(pokemon: UserPokemon, levelUp: LevelUpMove[]): MoveSet {
	return pokemon.knownMoveIds.length > 0
		? { moveIds: pokemon.moveIds, knownMoveIds: pokemon.knownMoveIds }
		: defaultMoveSet(levelUp, pokemon.level);
}

// New XP for a Pokémon: reaching a drawn level evolves it (same level, the new species' attributes),
// the levels crossed teach the level-up moves of the species along the way, and the current HP
// grows by the maximum HP gained. A fainted one stays fainted.
export async function gainExperience(
	transaction: Transaction,
	userId: string,
	pokemon: PokemonWithSpeciesStats,
	experience: number,
	links: EvolutionLink[],
): Promise<PokemonProgress> {
	const level = calculateLevelFromExperience(experience);
	const reached = resolveEvolutions(pokemon.pokemonId, level, pokemon, links);
	const evolved = await recordEvolutions(transaction, userId, pokemon.pokemonId, reached);
	const species = [pokemon.pokemonId, ...reached];
	const levelUp = await findLevelUpMoves(transaction, species);
	const newMoves = species.flatMap((id) => movesLearnedBetween(levelUp.get(id) ?? [], pokemon.level, level));
	const moveSet = learnMoves(currentMoveSet(pokemon, levelUp.get(pokemon.pokemonId) ?? []), newMoves);
	const oldMaxHp = pokemonStats(pokemon.pokemon.stats, pokemon.level).hp;
	const newMaxHp = pokemonStats(evolved.stats ?? pokemon.pokemon.stats, level).hp;
	const currentHp = pokemon.currentHp ?? oldMaxHp;
	await transaction.userPokemon.update({
		where: { id: pokemon.id },
		data: {
			experience,
			level,
			moveIds: moveSet.moveIds,
			knownMoveIds: moveSet.knownMoveIds,
			...(reached.length > 0 ? { pokemonId: reached[reached.length - 1] } : {}),
			currentHp: currentHp <= 0 ? 0 : Math.min(newMaxHp, currentHp + newMaxHp - oldMaxHp),
		},
	});
	return {
		evolutions: evolved.steps.map((step) => ({ userPokemonId: pokemon.id, level, ...step })),
		learnedMoves: await learnedMoveEvents(transaction, pokemon.id, moveSet.learned),
	};
}

// A stone evolution: same level and HP proportion kept as in gainExperience.
export async function evolveWithItem(
	transaction: Transaction,
	userId: string,
	pokemon: PokemonWithSpeciesStats,
	toPokemonId: number,
): Promise<PokemonEvolutionEvent[]> {
	const evolved = await recordEvolutions(transaction, userId, pokemon.pokemonId, [toPokemonId]);
	const oldMaxHp = pokemonStats(pokemon.pokemon.stats, pokemon.level).hp;
	const newMaxHp = pokemonStats(evolved.stats, pokemon.level).hp;
	const currentHp = pokemon.currentHp ?? oldMaxHp;
	const levelUp = await findLevelUpMoves(transaction, [pokemon.pokemonId]);
	const moveSet = currentMoveSet(pokemon, levelUp.get(pokemon.pokemonId) ?? []);
	await transaction.userPokemon.update({
		where: { id: pokemon.id },
		data: {
			pokemonId: toPokemonId,
			...moveSet,
			currentHp: currentHp <= 0 ? 0 : Math.min(newMaxHp, currentHp + newMaxHp - oldMaxHp),
		},
	});
	return evolved.steps.map((step) => ({ userPokemonId: pokemon.id, level: pokemon.level, ...step }));
}

// Teaches a TM/HM move: it joins the known moves and takes a free battle slot if there is one.
export async function teachMove(
	transaction: Transaction,
	pokemon: UserPokemon,
	moveId: number,
): Promise<LearnedMoveEvent[]> {
	const levelUp = await findLevelUpMoves(transaction, [pokemon.pokemonId]);
	const moveSet = learnMoves(currentMoveSet(pokemon, levelUp.get(pokemon.pokemonId) ?? []), [moveId]);
	await transaction.userPokemon.update({
		where: { id: pokemon.id },
		data: { moveIds: moveSet.moveIds, knownMoveIds: moveSet.knownMoveIds },
	});
	return learnedMoveEvents(transaction, pokemon.id, moveSet.learned);
}

// A new Pokémon of this species and level: drawn evolution levels, the species' moves up to the
// level and full HP. A wild one past its drawn levels arrives evolved.
export async function createTrainerPokemon(
	transaction: Transaction,
	userId: string,
	pokemonId: number,
	level: number,
	data: Pick<Prisma.UserPokemonUncheckedCreateInput, 'inParty' | 'partySlot'> = {},
): Promise<{ pokemon: UserPokemon; evolutions: PokemonEvolutionEvent[] }> {
	const evolutionLevels = rollEvolutionLevels();
	const reached = resolveEvolutions(pokemonId, level, evolutionLevels, await findEvolutionLinks(transaction));
	const evolved = await recordEvolutions(transaction, userId, pokemonId, reached);
	const speciesId = reached.length > 0 ? reached[reached.length - 1] : pokemonId;
	const speciesStats = evolved.stats ?? (await transaction.pokemon.findUniqueOrThrow({
		where: { id: pokemonId },
		select: { stats: true },
	})).stats;
	const levelUp = await findLevelUpMoves(transaction, [speciesId]);
	const pokemon = await transaction.userPokemon.create({
		data: {
			userId,
			pokemonId: speciesId,
			inParty: data.inParty ?? false,
			partySlot: data.partySlot ?? null,
			experience: level === 1 ? 0 : level ** 3,
			level,
			...evolutionLevels,
			...defaultMoveSet(levelUp.get(speciesId) ?? [], level),
			currentHp: pokemonStats(speciesStats, level).hp,
		},
	});
	return {
		pokemon,
		evolutions: evolved.steps.map((step) => ({ userPokemonId: pokemon.id, level, ...step })),
	};
}
