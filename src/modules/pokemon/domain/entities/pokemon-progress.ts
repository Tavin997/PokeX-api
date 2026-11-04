// What happens to a trainer's Pokémon as it grows, reported to the client after a battle, a
// capture or an item.
export interface EvolvedSpecies {
	id: number;
	name: string;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	types: unknown;
}

// One evolution step (a big level jump may bring two).
export interface PokemonEvolutionEvent {
	userPokemonId: string;
	level: number;
	from: EvolvedSpecies;
	to: EvolvedSpecies;
}

// A move learned on leveling up or from a TM/HM; `equipped` when it went to a free battle slot.
export interface LearnedMoveEvent {
	userPokemonId: string;
	moveId: number;
	moveName: string;
	equipped: boolean;
}

export interface PokemonProgress {
	evolutions: PokemonEvolutionEvent[];
	learnedMoves: LearnedMoveEvent[];
}
