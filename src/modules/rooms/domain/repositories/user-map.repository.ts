import { Prisma, UserMapProgress } from '@prisma/client';
import {
	PokemonHealth,
	UserPokemonWithPokemon,
} from '../../../users/domain/repositories/users.repository';

export abstract class UserMapRepository {
	abstract findByUserId(userId: string): Promise<UserMapProgress | null>;

	abstract createIfMissing(
		userId: string,
		map: Prisma.InputJsonValue,
	): Promise<UserMapProgress>;

	abstract startProgress(userId: string, nodeId: string): Promise<boolean>;

	abstract advanceProgress(
		userId: string,
		expectedCurrentNodeId: string,
		nodeId: string,
		visitedNodeIds: string[],
		encounterPokemonId: number | null,
		healParty: boolean,
	): Promise<boolean>;

	abstract findPartyPokemon(
		userId: string,
		userPokemonId: string,
	): Promise<PokemonHealth | null>;

	abstract findParty(userId: string): Promise<UserPokemonWithPokemon[]>;

	abstract startBattle(
		userId: string,
		battleState: Prisma.InputJsonValue,
		playerPokemonId: string,
		playerCurrentHp: number,
	): Promise<boolean>;

	abstract updateBattle(
		userId: string,
		expectedTurn: number,
		battleState: Prisma.InputJsonValue | null,
		pokemonId: string,
		currentHp: number,
	): Promise<boolean>;
}
