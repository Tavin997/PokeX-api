export type MajorStatus = 'SLEEP' | 'POISON' | 'TOXIC' | 'BURN' | 'PARALYSIS' | 'FREEZE';
export type StageStat = 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed' | 'accuracy' | 'evasion';

// What a move does besides (or instead of) plain damage, following the games. Chances are percentages.
export interface MoveEffect {
	ailment?: { status: MajorStatus; chance: number } | { status: 'TRI_ATTACK'; chance: number };
	confuse?: number;
	flinch?: number;
	stats?: { target: 'self' | 'target'; changes: Partial<Record<StageStat, number>>; chance: number };
	drain?: number;
	recoil?: number;
	heal?: number;
	rest?: true;
	fixedDamage?: number | 'LEVEL' | 'PSYWAVE';
	ohko?: true;
	hits?: [number, number];
	leechSeed?: true;
	screen?: 'REFLECT' | 'LIGHT_SCREEN';
	trap?: true;
	selfDestruct?: true;
	recharge?: true;
	charge?: { invulnerable?: true; boost?: Partial<Record<StageStat, number>> };
	rampage?: true;
	crashOnMiss?: true;
	requiresSleepingTarget?: true;
	priority?: number;
	powder?: true;
	metronome?: true;
	transform?: true;
	nothing?: true;
	power?: number;
}

const SLEEP = { ailment: { status: 'SLEEP', chance: 100 } } as const;
const PARALYZE = { ailment: { status: 'PARALYSIS', chance: 100 } } as const;

export const MOVE_EFFECTS: Record<string, MoveEffect> = {
	'fire-punch': { ailment: { status: 'BURN', chance: 10 } },
	'ice-punch': { ailment: { status: 'FREEZE', chance: 10 } },
	'thunder-punch': { ailment: { status: 'PARALYSIS', chance: 10 } },
	guillotine: { ohko: true },
	'swords-dance': { stats: { target: 'self', changes: { attack: 2 }, chance: 100 } },
	fly: { charge: { invulnerable: true } },
	bind: { trap: true },
	stomp: { flinch: 30 },
	'double-kick': { hits: [2, 2] },
	headbutt: { flinch: 30 },
	'fury-attack': { hits: [2, 5] },
	'body-slam': { ailment: { status: 'PARALYSIS', chance: 30 } },
	wrap: { trap: true },
	'take-down': { recoil: 1 / 4 },
	'double-edge': { recoil: 1 / 3 },
	'poison-sting': { ailment: { status: 'POISON', chance: 30 } },
	twineedle: { hits: [2, 2], ailment: { status: 'POISON', chance: 20 } },
	'pin-missile': { hits: [2, 5] },
	bite: { flinch: 30 },
	sing: SLEEP,
	acid: { stats: { target: 'target', changes: { 'special-defense': -1 }, chance: 10 } },
	ember: { ailment: { status: 'BURN', chance: 10 } },
	flamethrower: { ailment: { status: 'BURN', chance: 10 } },
	'ice-beam': { ailment: { status: 'FREEZE', chance: 10 } },
	blizzard: { ailment: { status: 'FREEZE', chance: 10 } },
	psybeam: { confuse: 10 },
	'bubble-beam': { stats: { target: 'target', changes: { speed: -1 }, chance: 10 } },
	'aurora-beam': { stats: { target: 'target', changes: { attack: -1 }, chance: 10 } },
	'hyper-beam': { recharge: true },
	submission: { recoil: 1 / 4 },
	// Gen 1 Low Kick: fixed power with a flinch chance (there is no weight data).
	'low-kick': { power: 50, flinch: 30 },
	'seismic-toss': { fixedDamage: 'LEVEL' },
	absorb: { drain: 1 / 2 },
	'mega-drain': { drain: 1 / 2 },
	'leech-seed': { leechSeed: true, powder: true },
	'solar-beam': { charge: {} },
	'stun-spore': { ...PARALYZE, powder: true },
	'sleep-powder': { ...SLEEP, powder: true },
	'petal-dance': { rampage: true },
	'string-shot': { stats: { target: 'target', changes: { speed: -2 }, chance: 100 } },
	'dragon-rage': { fixedDamage: 40 },
	'fire-spin': { trap: true },
	'thunder-shock': { ailment: { status: 'PARALYSIS', chance: 10 } },
	thunderbolt: { ailment: { status: 'PARALYSIS', chance: 10 } },
	'thunder-wave': PARALYZE,
	thunder: { ailment: { status: 'PARALYSIS', chance: 30 } },
	fissure: { ohko: true },
	dig: { charge: { invulnerable: true } },
	toxic: { ailment: { status: 'TOXIC', chance: 100 } },
	confusion: { confuse: 10 },
	psychic: { stats: { target: 'target', changes: { 'special-defense': -1 }, chance: 10 } },
	hypnosis: SLEEP,
	agility: { stats: { target: 'self', changes: { speed: 2 }, chance: 100 } },
	'quick-attack': { priority: 1 },
	teleport: { nothing: true },
	'night-shade': { fixedDamage: 'LEVEL' },
	screech: { stats: { target: 'target', changes: { defense: -2 }, chance: 100 } },
	recover: { heal: 1 / 2 },
	harden: { stats: { target: 'self', changes: { defense: 1 }, chance: 100 } },
	'confuse-ray': { confuse: 100 },
	withdraw: { stats: { target: 'self', changes: { defense: 1 }, chance: 100 } },
	barrier: { stats: { target: 'self', changes: { defense: 2 }, chance: 100 } },
	'light-screen': { screen: 'LIGHT_SCREEN' },
	reflect: { screen: 'REFLECT' },
	metronome: { metronome: true },
	lick: { ailment: { status: 'PARALYSIS', chance: 30 } },
	smog: { ailment: { status: 'POISON', chance: 40 } },
	sludge: { ailment: { status: 'POISON', chance: 30 } },
	'bone-club': { flinch: 10 },
	'fire-blast': { ailment: { status: 'BURN', chance: 10 } },
	'skull-bash': { charge: { boost: { defense: 1 } } },
	amnesia: { stats: { target: 'self', changes: { 'special-defense': 2 }, chance: 100 } },
	'soft-boiled': { heal: 1 / 2 },
	'high-jump-kick': { crashOnMiss: true },
	glare: PARALYZE,
	'dream-eater': { drain: 1 / 2, requiresSleepingTarget: true },
	'leech-life': { drain: 1 / 2 },
	'lovely-kiss': SLEEP,
	'sky-attack': { charge: {}, flinch: 30 },
	transform: { transform: true },
	bubble: { stats: { target: 'target', changes: { speed: -1 }, chance: 10 } },
	'dizzy-punch': { confuse: 20 },
	psywave: { fixedDamage: 'PSYWAVE' },
	splash: { nothing: true },
	explosion: { selfDestruct: true },
	bonemerang: { hits: [2, 2] },
	rest: { rest: true },
	'rock-slide': { flinch: 30 },
	'tri-attack': { ailment: { status: 'TRI_ATTACK', chance: 20 } },
	outrage: { rampage: true },
};

export function getMoveEffect(moveName: string): MoveEffect {
	return MOVE_EFFECTS[moveName] ?? {};
}

// Used when a Pokémon has no PP left on any move: always hits, typeless, and hurts the user.
export const STRUGGLE_MOVE_ID = 165;
