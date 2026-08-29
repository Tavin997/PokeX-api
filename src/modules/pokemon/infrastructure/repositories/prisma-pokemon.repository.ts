import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
	BasicPokemon,
	PokemonRepository,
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

	findRandomStarters(quantity: number): Promise<BasicPokemon[]> {
		return this.prisma.$queryRaw<BasicPokemon[]>(Prisma.sql`
			SELECT
				id,
				name,
				front_sprite_url AS "frontSpriteUrl",
				back_sprite_url AS "backSpriteUrl",
				types,
				stats
			FROM pokemon
			ORDER BY RANDOM()
			LIMIT ${quantity}
		`);
	}
}