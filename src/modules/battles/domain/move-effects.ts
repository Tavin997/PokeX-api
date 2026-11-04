export type MajorStatus = 'SLEEP' | 'POISON' | 'TOXIC' | 'BURN' | 'PARALYSIS' | 'FREEZE';
export type StageStat = 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed' | 'accuracy' | 'evasion';
export type Weather = 'RAIN' | 'SUN' | 'SANDSTORM' | 'HAIL';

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
	// HALF: half the target's HP (Super Fang); ENDEAVOR: down to the user's HP.
	fixedDamage?: number | 'LEVEL' | 'PSYWAVE' | 'HALF' | 'ENDEAVOR';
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
	// Gen 3 moves handled by the engine.
	protect?: true;
	endure?: true;
	haze?: true;
	mist?: true;
	safeguard?: true;
	bellyDrum?: true;
	curse?: true;
	weather?: Weather;
	cureSelf?: MajorStatus[];
	psychUp?: true;
	yawn?: true;
	ingrain?: true;
	lockOn?: true;
	// Counter / Mirror Coat: twice the damage of that class taken this turn.
	counter?: 'physical' | 'special';
	falseSwipe?: true;
	// Flail / Reversal: the lower the user's HP, the stronger.
	lowHpPower?: true;
	magnitude?: true;
	// Facade: doubles when the user has a status problem.
	facade?: true;
	// Fake Out: only on the first turn in battle.
	firstTurnOnly?: true;
	// Focus Punch: fails when the user was hit earlier in the turn.
	failsIfHit?: true;
	sunSkipsCharge?: true;
	rainNeverMisses?: true;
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
	'stun-spore': { ...PARALYZE, powder: true },
	'sleep-powder': { ...SLEEP, powder: true },
	'petal-dance': { rampage: true },
	'string-shot': { stats: { target: 'target', changes: { speed: -2 }, chance: 100 } },
	'dragon-rage': { fixedDamage: 40 },
	'fire-spin': { trap: true },
	'thunder-shock': { ailment: { status: 'PARALYSIS', chance: 10 } },
	thunderbolt: { ailment: { status: 'PARALYSIS', chance: 10 } },
	'thunder-wave': PARALYZE,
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

	// FireRed moves the PokéAPI metadata does not describe (the rest come from Move.effect).
	'self-destruct': { selfDestruct: true },
	bounce: { charge: { invulnerable: true }, ailment: { status: 'PARALYSIS', chance: 30 } },
	dive: { charge: { invulnerable: true } },
	thrash: { rampage: true },
	'jump-kick': { crashOnMiss: true },
	'fake-out': { priority: 3, flinch: 100, firstTurnOnly: true },
	facade: { facade: true },
	'false-swipe': { falseSwipe: true },
	'hidden-power': { power: 60 },
	// No friendship in the game: both at a middle power.
	return: { power: 70 },
	frustration: { power: 70 },
	'focus-punch': { priority: -3, failsIfHit: true },
	'solar-beam': { charge: {}, sunSkipsCharge: true },
	thunder: { ailment: { status: 'PARALYSIS', chance: 30 }, rainNeverMisses: true },
	'sonic-boom': { fixedDamage: 20 },
	'super-fang': { fixedDamage: 'HALF' },
	endeavor: { fixedDamage: 'ENDEAVOR' },
	counter: { priority: -5, counter: 'physical' },
	'mirror-coat': { priority: -5, counter: 'special' },
	flail: { lowHpPower: true },
	reversal: { lowHpPower: true },
	magnitude: { magnitude: true },
	'horn-drill': { ohko: true },
	'sheer-cold': { ohko: true },
	'secret-power': { ailment: { status: 'PARALYSIS', chance: 30 } },
	// FireRed's Rapid Spin does not raise Speed.
	'rapid-spin': {},
	'spit-up': { nothing: true },
	snore: { nothing: true },
	'sleep-talk': { nothing: true },
	protect: { priority: 4, protect: true },
	detect: { priority: 4, protect: true },
	endure: { priority: 4, endure: true },
	haze: { haze: true },
	mist: { mist: true },
	safeguard: { safeguard: true },
	'belly-drum': { bellyDrum: true },
	curse: { curse: true },
	'rain-dance': { weather: 'RAIN' },
	'sunny-day': { weather: 'SUN' },
	sandstorm: { weather: 'SANDSTORM' },
	hail: { weather: 'HAIL' },
	refresh: { cureSelf: ['BURN', 'POISON', 'TOXIC', 'PARALYSIS'] },
	aromatherapy: { cureSelf: ['SLEEP', 'POISON', 'TOXIC', 'BURN', 'PARALYSIS', 'FREEZE'] },
	'heal-bell': { cureSelf: ['SLEEP', 'POISON', 'TOXIC', 'BURN', 'PARALYSIS', 'FREEZE'] },
	'psych-up': { psychUp: true },
	yawn: { yawn: true },
	ingrain: { ingrain: true },
	'lock-on': { lockOn: true },
	'mind-reader': { lockOn: true },
};

// The hand-written entry wins over the one derived from the PokéAPI metadata.
export function getMoveEffect(move: { name: string; effect?: MoveEffect }): MoveEffect {
	return MOVE_EFFECTS[move.name] ?? move.effect ?? {};
}

// Used when a Pokémon has no PP left on any move: always hits, typeless, and hurts the user.
export const STRUGGLE_MOVE_ID = 165;
