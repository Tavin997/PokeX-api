import { Controller, Get } from '@nestjs/common';
import { GetStarterPokemonUseCase } from '../../application/use-cases/get-starter-pokemon.use-case';

@Controller('pokemon')
export class PokemonController {
	constructor(
		private readonly getStarterPokemonUseCase: GetStarterPokemonUseCase,
	) {}

	@Get('starters')
	getStarters() {
		return this.getStarterPokemonUseCase.execute();
	}
}