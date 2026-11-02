import { findGym, Gym, GYMS } from './gym.entity';

export type MapNodeType = 'START' | 'BATTLE' | 'EVENT' | 'SHOP' | 'HEAL' | 'BOSS';

export interface MapNode {
	id: string;
	type: MapNodeType;
	x: number;
	nextNodeIds: string[];
}

export interface MapFloor {
	index: number;
	nodes: MapNode[];
}

export interface RoguelikeMap {
	mapId: string;
	// Maps saved before gyms existed have no gym and play as gym 1.
	gym?: number;
	startNodeId: string;
	bossNodeId: string;
	floors: MapFloor[];
}

export function isRoguelikeMap(value: unknown): value is RoguelikeMap {
	if (typeof value !== 'object' || value === null) {
		return false;
	}

	const candidate = value as Record<string, unknown>;
	if (
		typeof candidate.mapId !== 'string' ||
		typeof candidate.startNodeId !== 'string' ||
		typeof candidate.bossNodeId !== 'string' ||
		(candidate.gym !== undefined && typeof candidate.gym !== 'number') ||
		!Array.isArray(candidate.floors)
	) {
		return false;
	}

	return candidate.floors.every((floor) => {
		if (typeof floor !== 'object' || floor === null) {
			return false;
		}

		const candidateFloor = floor as Record<string, unknown>;
		if (typeof candidateFloor.index !== 'number' || !Array.isArray(candidateFloor.nodes)) {
			return false;
		}

		return candidateFloor.nodes.every((node) => {
			if (typeof node !== 'object' || node === null) {
				return false;
			}

			const candidateNode = node as Record<string, unknown>;
			return (
				typeof candidateNode.id === 'string' &&
				['START', 'BATTLE', 'EVENT', 'SHOP', 'HEAL', 'BOSS'].includes(
					candidateNode.type as string,
				) &&
				typeof candidateNode.x === 'number' &&
				Array.isArray(candidateNode.nextNodeIds) &&
				candidateNode.nextNodeIds.every((id) => typeof id === 'string')
			);
		});
	});
}

export function getMapGym(map: RoguelikeMap): Gym {
	return findGym(map.gym ?? 1) ?? GYMS[0];
}
