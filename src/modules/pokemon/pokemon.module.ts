import { Module } from '@nestjs/common';
import { GetStarterPokemonUseCase } from './application/use-cases/get-starter-pokemon.use-case';
import { PrismaPokemonRepository } from './infrastructure/repositories/prisma-pokemon.repository';
import { PokemonRepository } from './domain/repositories/pokemon.repository';
import { PokemonController } from './presentation/controllers/pokemon.controller';

@Module({
	controllers: [PokemonController],
	providers: [
		GetStarterPokemonUseCase,
		PrismaPokemonRepository,
		{ provide: PokemonRepository, useExisting: PrismaPokemonRepository },
	],
	exports: [PokemonRepository],
})
export class PokemonModule {}
