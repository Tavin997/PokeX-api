// Downloads the FireRed/LeafGreen data the game uses from the PokéAPI and writes it to prisma/:
// - firered-moves.json: every move the 151 species learn by level or TM/HM, with the values they
//   had in FireRed (past_values) and an effect derived from the move metadata (move-effects.ts
//   overrides it by name);
// - firered-learnsets.json: level-up moves and TM/HM moves per species;
// - firered-items.json: the items the game keeps, with the adaptation (pt-BR name, effect, price).
// Run by hand (`node prisma/fetch-firered-data.js`); the seed never calls the PokéAPI.
const fs = require('node:fs');
const path = require('node:path');

const API = 'https://pokeapi.co/api/v2';
const VERSION_GROUP = 'firered-leafgreen';
const FIRERED_VERSION_GROUP_ID = 7;
const FIRST_GENERATION_SIZE = 151;
const CONCURRENCY = 8;

const cache = new Map();
async function get(url) {
	const full = url.startsWith('http') ? url : `${API}/${url}`;
	if (!cache.has(full)) {
		cache.set(full, (async () => {
			for (let attempt = 1; ; attempt += 1) {
				const response = await fetch(full);
				if (response.ok) {
					return response.json();
				}
				if (attempt >= 4) {
					throw new Error(`${response.status} ao buscar ${full}`);
				}
				await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
			}
		})());
	}
	return cache.get(full);
}

async function mapLimited(items, worker) {
	const results = new Array(items.length);
	let next = 0;
	await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
		while (next < items.length) {
			const index = next;
			next += 1;
			results[index] = await worker(items[index], index);
		}
	}));
	return results;
}

function idFromUrl(url) {
	return Number(url.split('/').filter(Boolean).pop());
}

// The value a move had in FireRed: the oldest past value recorded after FireRed, else today's.
function fireRedValue(move, field) {
	const later = move.past_values
		.filter((entry) => idFromUrl(entry.version_group.url) > FIRERED_VERSION_GROUP_ID && entry[field] !== null)
		.sort((a, b) => idFromUrl(a.version_group.url) - idFromUrl(b.version_group.url));
	if (later.length === 0) {
		return field === 'type' ? move.type.name : move[field];
	}
	return field === 'type' ? later[0].type.name : later[0][field];
}

const STATUS_AILMENTS = {
	paralysis: 'PARALYSIS',
	sleep: 'SLEEP',
	freeze: 'FREEZE',
	burn: 'BURN',
	poison: 'POISON',
};
const SELF_LOWERING_MOVES = ['overheat', 'superpower', 'psycho-boost', 'close-combat', 'leaf-storm', 'draco-meteor'];
const STAGE_STATS = ['attack', 'defense', 'special-attack', 'special-defense', 'speed', 'accuracy', 'evasion'];

// Effect in the shape of MoveEffect (src/modules/battles/domain/move-effects.ts).
function deriveEffect(move) {
	const meta = move.meta;
	const effect = {};
	if (move.priority !== 0) {
		effect.priority = move.priority;
	}
	if (!meta) {
		return effect;
	}
	const category = meta.category.name;
	const ailment = meta.ailment?.name;
	const isStatus = move.damage_class.name === 'status';
	const chanceOf = (value) => (value > 0 ? value : 100);
	if (STATUS_AILMENTS[ailment]) {
		effect.ailment = { status: STATUS_AILMENTS[ailment], chance: chanceOf(meta.ailment_chance) };
	}
	if (ailment === 'confusion') {
		effect.confuse = chanceOf(meta.ailment_chance);
	}
	if (ailment === 'trap') {
		effect.trap = true;
	}
	if (ailment === 'leech-seed') {
		effect.leechSeed = true;
	}
	if (meta.flinch_chance > 0) {
		effect.flinch = meta.flinch_chance;
	}
	if (meta.drain > 0) {
		effect.drain = meta.drain / 100;
	}
	if (meta.drain < 0) {
		effect.recoil = -meta.drain / 100;
	}
	if (meta.healing > 0 && isStatus) {
		effect.heal = meta.healing / 100;
	}
	if (meta.min_hits && meta.max_hits && meta.max_hits > 1) {
		effect.hits = [meta.min_hits, meta.max_hits];
	}
	if (category === 'ohko') {
		effect.ohko = true;
	}
	const changes = Object.fromEntries(move.stat_changes
		.filter(({ stat }) => STAGE_STATS.includes(stat.name))
		.map(({ change, stat }) => [stat.name, change]));
	if (Object.keys(changes).length > 0) {
		// Raises go to the user (except Swagger/Flatter); drops go to the target, except the moves
		// that weaken the user after hitting (Overheat, Superpower...).
		const raises = Object.values(changes).every((change) => change > 0);
		const self = move.target.name === 'user' || SELF_LOWERING_MOVES.includes(move.name) ||
			(raises && category !== 'swagger');
		effect.stats = { target: self ? 'self' : 'target', changes, chance: chanceOf(meta.stat_chance) };
	}
	if (isStatus && Object.keys(effect).every((key) => key === 'priority') && category !== 'heal') {
		effect.nothing = true;
	}
	return effect;
}

// Price in coins: the campaign pays 10 per battle, so the stronger items cost much more.
function machinePrice(move) {
	if (!move.power) {
		return 600;
	}
	return 200 + move.power * 15;
}

const STATUSES_ALL = ['SLEEP', 'POISON', 'TOXIC', 'BURN', 'PARALYSIS', 'FREEZE'];

// The items the game keeps, adapted. `effect.kind` is read by the item rules in the backend.
const ITEMS = [
	// Poké Bolas: bonus in points over the drawn capture chance.
	{ name: 'poke-ball', displayName: 'Poké Bola', category: 'POKE_BALL', price: 20, description: 'Tenta capturar um Pokémon selvagem.', effect: { kind: 'BALL', bonus: 0 } },
	{ name: 'great-ball', displayName: 'Grande Bola', category: 'POKE_BALL', price: 60, description: 'Chance de captura maior (+15 pontos).', effect: { kind: 'BALL', bonus: 15 } },
	{ name: 'ultra-ball', displayName: 'Ultra Bola', category: 'POKE_BALL', price: 150, description: 'Chance de captura bem maior (+30 pontos).', effect: { kind: 'BALL', bonus: 30 } },
	{ name: 'master-ball', displayName: 'Bola Mestra', category: 'POKE_BALL', price: 5000, description: 'Captura sem falhar (exceto míticos e lendários).', effect: { kind: 'BALL', bonus: 100, guaranteed: true } },

	// Remédios: só na campanha (no mapa ou na batalha, gastando o turno).
	{ name: 'potion', displayName: 'Poção', category: 'MEDICINE', price: 15, description: 'Recupera 20 de HP.', effect: { kind: 'HEAL_HP', amount: 20 } },
	{ name: 'super-potion', displayName: 'Super Poção', category: 'MEDICINE', price: 35, description: 'Recupera 50 de HP.', effect: { kind: 'HEAL_HP', amount: 50 } },
	{ name: 'hyper-potion', displayName: 'Hiper Poção', category: 'MEDICINE', price: 80, description: 'Recupera 200 de HP.', effect: { kind: 'HEAL_HP', amount: 200 } },
	{ name: 'max-potion', displayName: 'Poção Máxima', category: 'MEDICINE', price: 180, description: 'Recupera todo o HP.', effect: { kind: 'HEAL_HP', amount: 'FULL' } },
	{ name: 'full-restore', displayName: 'Restauração Total', category: 'MEDICINE', price: 250, description: 'Recupera todo o HP e cura qualquer problema de status.', effect: { kind: 'HEAL_HP', amount: 'FULL', cures: STATUSES_ALL, confusion: true } },
	{ name: 'fresh-water', displayName: 'Água Fresca', category: 'MEDICINE', price: 30, description: 'Recupera 50 de HP.', effect: { kind: 'HEAL_HP', amount: 50 } },
	{ name: 'soda-pop', displayName: 'Refrigerante', category: 'MEDICINE', price: 35, description: 'Recupera 60 de HP.', effect: { kind: 'HEAL_HP', amount: 60 } },
	{ name: 'lemonade', displayName: 'Limonada', category: 'MEDICINE', price: 45, description: 'Recupera 80 de HP.', effect: { kind: 'HEAL_HP', amount: 80 } },
	{ name: 'moomoo-milk', displayName: 'Leite Moomoo', category: 'MEDICINE', price: 55, description: 'Recupera 100 de HP.', effect: { kind: 'HEAL_HP', amount: 100 } },
	{ name: 'berry-juice', displayName: 'Suco de Fruta', category: 'MEDICINE', price: 15, description: 'Recupera 20 de HP.', effect: { kind: 'HEAL_HP', amount: 20 } },
	{ name: 'energy-powder', displayName: 'Pó Energético', category: 'MEDICINE', price: 25, description: 'Recupera 50 de HP. É amargo.', effect: { kind: 'HEAL_HP', amount: 50 } },
	{ name: 'energy-root', displayName: 'Raiz Energética', category: 'MEDICINE', price: 70, description: 'Recupera 200 de HP. É muito amarga.', effect: { kind: 'HEAL_HP', amount: 200 } },
	{ name: 'revive', displayName: 'Reviver', category: 'MEDICINE', price: 120, description: 'Revive um Pokémon desmaiado com metade do HP.', effect: { kind: 'REVIVE', fraction: 0.5 } },
	{ name: 'max-revive', displayName: 'Reviver Máximo', category: 'MEDICINE', price: 300, description: 'Revive um Pokémon desmaiado com todo o HP.', effect: { kind: 'REVIVE', fraction: 1 } },
	{ name: 'revival-herb', displayName: 'Erva Revitalizante', category: 'MEDICINE', price: 200, description: 'Revive um Pokémon desmaiado com todo o HP. É muito amarga.', effect: { kind: 'REVIVE', fraction: 1 } },
	{ name: 'antidote', displayName: 'Antídoto', category: 'MEDICINE', price: 10, description: 'Cura o envenenamento.', effect: { kind: 'CURE_STATUS', cures: ['POISON', 'TOXIC'] } },
	{ name: 'paralyze-heal', displayName: 'Antiparalisia', category: 'MEDICINE', price: 15, description: 'Cura a paralisia.', effect: { kind: 'CURE_STATUS', cures: ['PARALYSIS'] } },
	{ name: 'awakening', displayName: 'Despertar', category: 'MEDICINE', price: 15, description: 'Acorda um Pokémon adormecido.', effect: { kind: 'CURE_STATUS', cures: ['SLEEP'] } },
	{ name: 'burn-heal', displayName: 'Antiqueimadura', category: 'MEDICINE', price: 15, description: 'Cura a queimadura.', effect: { kind: 'CURE_STATUS', cures: ['BURN'] } },
	{ name: 'ice-heal', displayName: 'Antigelo', category: 'MEDICINE', price: 15, description: 'Descongela um Pokémon.', effect: { kind: 'CURE_STATUS', cures: ['FREEZE'] } },
	{ name: 'full-heal', displayName: 'Cura Total', category: 'MEDICINE', price: 50, description: 'Cura qualquer problema de status e a confusão.', effect: { kind: 'CURE_STATUS', cures: STATUSES_ALL, confusion: true } },
	{ name: 'heal-powder', displayName: 'Pó Curativo', category: 'MEDICINE', price: 30, description: 'Cura qualquer problema de status. É amargo.', effect: { kind: 'CURE_STATUS', cures: STATUSES_ALL } },
	{ name: 'lava-cookie', displayName: 'Biscoito de Lava', category: 'MEDICINE', price: 40, description: 'Cura qualquer problema de status e a confusão.', effect: { kind: 'CURE_STATUS', cures: STATUSES_ALL, confusion: true } },
	{ name: 'ether', displayName: 'Éter', category: 'MEDICINE', price: 60, description: 'Recupera 10 PP de um golpe (na batalha).', effect: { kind: 'RESTORE_PP', amount: 10, allMoves: false } },
	{ name: 'max-ether', displayName: 'Éter Máximo', category: 'MEDICINE', price: 120, description: 'Recupera todo o PP de um golpe (na batalha).', effect: { kind: 'RESTORE_PP', amount: 'FULL', allMoves: false } },
	{ name: 'elixir', displayName: 'Elixir', category: 'MEDICINE', price: 150, description: 'Recupera 10 PP de todos os golpes (na batalha).', effect: { kind: 'RESTORE_PP', amount: 10, allMoves: true } },
	{ name: 'max-elixir', displayName: 'Elixir Máximo', category: 'MEDICINE', price: 300, description: 'Recupera todo o PP de todos os golpes (na batalha).', effect: { kind: 'RESTORE_PP', amount: 'FULL', allMoves: true } },

	// Itens de batalha: +1 estágio até o Pokémon sair.
	{ name: 'x-attack', displayName: 'Ataque X', category: 'BATTLE', price: 40, description: 'Aumenta o Ataque na batalha.', effect: { kind: 'STAT_BOOST', stat: 'attack', stages: 1 } },
	{ name: 'x-defense', displayName: 'Defesa X', category: 'BATTLE', price: 40, description: 'Aumenta a Defesa na batalha.', effect: { kind: 'STAT_BOOST', stat: 'defense', stages: 1 } },
	{ name: 'x-sp-atk', displayName: 'Especial X', category: 'BATTLE', price: 40, description: 'Aumenta o Ataque Especial na batalha.', effect: { kind: 'STAT_BOOST', stat: 'special-attack', stages: 1 } },
	{ name: 'x-speed', displayName: 'Velocidade X', category: 'BATTLE', price: 40, description: 'Aumenta a Velocidade na batalha.', effect: { kind: 'STAT_BOOST', stat: 'speed', stages: 1 } },
	{ name: 'x-accuracy', displayName: 'Precisão X', category: 'BATTLE', price: 50, description: 'Aumenta a Precisão na batalha.', effect: { kind: 'STAT_BOOST', stat: 'accuracy', stages: 1 } },

	{ name: 'rare-candy', displayName: 'Doce Raro', category: 'LEVEL', price: 400, description: 'Sobe 1 nível (pode evoluir e aprender golpes).', effect: { kind: 'RARE_CANDY', levels: 1 } },

	// Pedras: os Pokémon que evoluem por pedra só evoluem assim.
	{ name: 'fire-stone', displayName: 'Pedra de Fogo', category: 'EVOLUTION', price: 500, description: 'Faz certos Pokémon evoluírem.', effect: { kind: 'EVOLUTION_STONE' } },
	{ name: 'water-stone', displayName: 'Pedra da Água', category: 'EVOLUTION', price: 500, description: 'Faz certos Pokémon evoluírem.', effect: { kind: 'EVOLUTION_STONE' } },
	{ name: 'thunder-stone', displayName: 'Pedra do Trovão', category: 'EVOLUTION', price: 500, description: 'Faz certos Pokémon evoluírem.', effect: { kind: 'EVOLUTION_STONE' } },
	{ name: 'leaf-stone', displayName: 'Pedra da Folha', category: 'EVOLUTION', price: 500, description: 'Faz certos Pokémon evoluírem.', effect: { kind: 'EVOLUTION_STONE' } },
	{ name: 'moon-stone', displayName: 'Pedra da Lua', category: 'EVOLUTION', price: 500, description: 'Faz certos Pokémon evoluírem.', effect: { kind: 'EVOLUTION_STONE' } },

	// Itens de segurar: um por Pokémon, valem na campanha e no PVP.
	{ name: 'leftovers', displayName: 'Restos', category: 'HELD', price: 1500, description: 'Recupera 1/16 do HP no fim de cada turno.', effect: { kind: 'HELD', held: 'LEFTOVERS' } },
	{ name: 'focus-band', displayName: 'Faixa do Foco', category: 'HELD', price: 800, description: '10% de chance de aguentar um golpe que nocautearia, com 1 de HP.', effect: { kind: 'HELD', held: 'FOCUS_BAND' } },
	{ name: 'quick-claw', displayName: 'Garra Rápida', category: 'HELD', price: 900, description: '20% de chance de agir primeiro.', effect: { kind: 'HELD', held: 'QUICK_CLAW' } },
	{ name: 'kings-rock', displayName: 'Pedra do Rei', category: 'HELD', price: 900, description: '10% de chance de fazer o alvo recuar com golpes de dano.', effect: { kind: 'HELD', held: 'KINGS_ROCK' } },
	{ name: 'shell-bell', displayName: 'Sino de Concha', category: 'HELD', price: 1200, description: 'Recupera 1/8 do dano causado.', effect: { kind: 'HELD', held: 'SHELL_BELL' } },
	{ name: 'choice-band', displayName: 'Faixa de Escolha', category: 'HELD', price: 2500, description: 'Ataque ×1,5, mas prende ao primeiro golpe usado.', effect: { kind: 'HELD', held: 'CHOICE_BAND' } },
	{ name: 'bright-powder', displayName: 'Pó Brilhante', category: 'HELD', price: 800, description: 'Reduz em 10% a precisão dos golpes contra quem segura.', effect: { kind: 'HELD', held: 'BRIGHT_POWDER' } },
	{ name: 'lucky-egg', displayName: 'Ovo da Sorte', category: 'HELD', price: 2000, description: 'Quem segura ganha 50% a mais de XP.', effect: { kind: 'HELD', held: 'LUCKY_EGG' } },
	{ name: 'amulet-coin', displayName: 'Moeda Amuleto', category: 'HELD', price: 1500, description: 'Dobra as moedas da batalha em que quem segura lutou.', effect: { kind: 'HELD', held: 'AMULET_COIN' } },
	...[
		['silk-scarf', 'Lenço de Seda', 'normal'],
		['charcoal', 'Carvão', 'fire'],
		['mystic-water', 'Água Mística', 'water'],
		['magnet', 'Ímã', 'electric'],
		['miracle-seed', 'Semente Milagrosa', 'grass'],
		['never-melt-ice', 'Gelo Eterno', 'ice'],
		['black-belt', 'Faixa Preta', 'fighting'],
		['poison-barb', 'Farpa Venenosa', 'poison'],
		['soft-sand', 'Areia Macia', 'ground'],
		['sharp-beak', 'Bico Afiado', 'flying'],
		['twisted-spoon', 'Colher Torta', 'psychic'],
		['silver-powder', 'Pó Prateado', 'bug'],
		['hard-stone', 'Pedra Dura', 'rock'],
		['spell-tag', 'Etiqueta Mística', 'ghost'],
		['dragon-fang', 'Presa de Dragão', 'dragon'],
		['black-glasses', 'Óculos Escuros', 'dark'],
		['metal-coat', 'Revestimento Metálico', 'steel'],
	].map(([name, displayName, type]) => ({
		name,
		displayName,
		category: 'HELD',
		price: 600,
		description: `Golpes do tipo ${type} causam 10% a mais de dano.`,
		effect: { kind: 'HELD', held: 'TYPE_BOOST', type },
	})),
];

async function main() {
	const species = await mapLimited(
		Array.from({ length: FIRST_GENERATION_SIZE }, (_, index) => index + 1),
		(id) => get(`pokemon/${id}`),
	);

	const learnsets = species.map((pokemon) => {
		const levelUp = [];
		const machines = [];
		for (const { move, version_group_details: details } of pokemon.moves) {
			for (const detail of details) {
				if (detail.version_group.name !== VERSION_GROUP) {
					continue;
				}
				const moveId = idFromUrl(move.url);
				if (detail.move_learn_method.name === 'level-up') {
					levelUp.push({ level: Math.max(1, detail.level_learned_at), moveId });
				}
				if (detail.move_learn_method.name === 'machine' && !machines.includes(moveId)) {
					machines.push(moveId);
				}
			}
		}
		levelUp.sort((a, b) => a.level - b.level || a.moveId - b.moveId);
		machines.sort((a, b) => a - b);
		return { pokemonId: pokemon.id, levelUp, machines };
	});
	const missing = learnsets.filter(({ levelUp }) => levelUp.length === 0);
	if (missing.length > 0) {
		throw new Error(`Sem golpes por nível no FireRed: ${missing.map(({ pokemonId }) => pokemonId).join(', ')}`);
	}

	const machineItemNames = [
		...Array.from({ length: 50 }, (_, index) => `tm${String(index + 1).padStart(2, '0')}`),
		...Array.from({ length: 7 }, (_, index) => `hm${String(index + 1).padStart(2, '0')}`),
	];
	const machineItems = await mapLimited(machineItemNames, async (name) => {
		const item = await get(`item/${name}`);
		const entry = item.machines.find(({ version_group }) => version_group.name === VERSION_GROUP);
		if (!entry) {
			throw new Error(`${name} não existe no FireRed`);
		}
		const machine = await get(entry.machine.url);
		return { item, moveId: idFromUrl(machine.move.url) };
	});

	const moveIds = [...new Set([
		...learnsets.flatMap(({ levelUp, machines }) => [...levelUp.map(({ moveId }) => moveId), ...machines]),
		...machineItems.map(({ moveId }) => moveId),
		165, // Struggle
	])].sort((a, b) => a - b);
	const rawMoves = await mapLimited(moveIds, (id) => get(`move/${id}`));
	const moves = rawMoves.map((move) => ({
		id: move.id,
		name: move.name,
		power: fireRedValue(move, 'power'),
		accuracy: fireRedValue(move, 'accuracy'),
		pp: fireRedValue(move, 'pp'),
		type: fireRedValue(move, 'type'),
		damageClass: move.damage_class.name,
		effect: deriveEffect(move),
	}));
	const movesById = new Map(moves.map((move) => [move.id, move]));

	const keptItems = await mapLimited(ITEMS, async (entry) => {
		const item = await get(`item/${entry.name}`);
		return {
			id: item.id,
			name: entry.name,
			displayName: entry.displayName,
			category: entry.category,
			price: entry.price,
			description: entry.description,
			spriteUrl: item.sprites?.default ?? null,
			effect: entry.effect,
		};
	});
	const machineEntries = machineItems.map(({ item, moveId }) => {
		const move = movesById.get(moveId);
		const isHm = item.name.startsWith('hm');
		return {
			id: item.id,
			name: item.name,
			displayName: `${item.name.toUpperCase()} ${move.name}`,
			category: 'MACHINE',
			price: Math.round(machinePrice(move) * (isHm ? 1.5 : 1)),
			description: isHm
				? `Ensina ${move.name} a um Pokémon compatível. Não é gasta.`
				: `Ensina ${move.name} a um Pokémon compatível. É gasta ao usar.`,
			spriteUrl: item.sprites?.default ?? null,
			effect: { kind: 'TEACH_MOVE', moveId, reusable: isHm },
		};
	});
	const items = [...keptItems, ...machineEntries].sort((a, b) => a.id - b.id);

	const write = (file, data) => fs.writeFileSync(path.join(__dirname, file), `${JSON.stringify(data, null, '\t')}\n`);
	write('firered-moves.json', moves);
	write('firered-learnsets.json', learnsets);
	write('firered-items.json', items);
	console.log(`${moves.length} golpes, ${learnsets.length} learnsets, ${items.length} itens.`);
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
