import { Injectable } from '@nestjs/common';
import {
	BasicPokemon,
	PokemonRepository,
} from '../../domain/repositories/pokemon.repository';

@Injectable()
export class GetStarterPokemonUseCase {
	constructor(private readonly pokemonRepository: PokemonRepository) {}

	execute(): Promise<BasicPokemon[]> {
		return this.pokemonRepository.findRandomStarters(3);
	}
}