import { Injectable } from '@nestjs/common';
import {
	BasicPokemon,
	PokemonRepository,
} from '../../domain/repositories/pokemon.repository';
import { BasicPokemonDto } from '../../presentation/dto/starter-pokemon.dto';

@Injectable()
export class GetStarterPokemonUseCase {
	constructor(private readonly pokemonRepository: PokemonRepository) {}

	execute(): Promise<BasicPokemonDto[]> {
		return this.pokemonRepository.findRandomStarters(3).then((pokemon) =>
			pokemon.map((entry) => Object.assign(new BasicPokemonDto(), entry)),
		);
	}
}