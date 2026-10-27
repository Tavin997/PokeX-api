import { Prisma, UserMapProgress } from '@prisma/client';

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
	): Promise<boolean>;
}
