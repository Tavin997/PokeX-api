import { Injectable } from '@nestjs/common';
import { PokemonRepository } from '../../domain/repositories/pokemon.repository';
import { BasicPokemonDto } from '../../presentation/dto/starter-pokemon.dto';

@Injectable()
export class GetStarterPokemonUseCase {
	constructor(private readonly pokemonRepository: PokemonRepository) {}

	execute(): Promise<BasicPokemonDto[]> {
		return this.pokemonRepository.findStarters().then((pokemon) =>
			pokemon.map((entry) => Object.assign(new BasicPokemonDto(), entry)),
		);
	}
}