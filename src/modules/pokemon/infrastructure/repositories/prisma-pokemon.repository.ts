import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	BasicPokemon,
	PokemonRepository,
	STARTER_POKEMON_IDS,
} from '../../domain/repositories/pokemon.repository';

@Injectable()
export class PrismaPokemonRepository implements PokemonRepository {
	constructor(private readonly prisma: PrismaService) {}

	findById(id: number): Promise<BasicPokemon | null> {
		return this.prisma.pokemon.findUnique({
			where: { id },
			select: {
				id: true,
				name: true,
				frontSpriteUrl: true,
				backSpriteUrl: true,
				types: true,
				stats: true,
			},
		});
	}

	findStarters(): Promise<BasicPokemon[]> {
		return this.prisma.pokemon.findMany({
			where: { id: { in: [...STARTER_POKEMON_IDS] } },
			select: {
				id: true,
				name: true,
				frontSpriteUrl: true,
				backSpriteUrl: true,
				types: true,
				stats: true,
			},
			orderBy: { id: 'asc' },
		});
	}
}