import { Injectable } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import {
	MapFloor,
	MapNode,
	MapNodeType,
	RoguelikeMap,
} from '../../domain/entities/roguelike-map.entity';

const PLAYABLE_FLOORS = 10;
const MIN_NODES_PER_FLOOR = 2;
const MAX_NODES_PER_FLOOR = 4;

const NODE_TYPE_WEIGHTS: Array<{ type: Exclude<MapNodeType, 'START' | 'BOSS'>; weight: number }> = [
	{ type: 'BATTLE', weight: 55 },
	{ type: 'EVENT', weight: 20 },
	{ type: 'SHOP', weight: 12 },
	{ type: 'HEAL', weight: 13 },
];

@Injectable()
export class GenerateRoguelikeMapUseCase {
	execute(): RoguelikeMap {
		const startNode: MapNode = {
			id: 'floor-0-node-0',
			type: 'START',
			x: 50,
			nextNodeIds: [],
		};

		const floors: MapFloor[] = [{ index: 0, nodes: [startNode] }];

		for (let floorIndex = 1; floorIndex <= PLAYABLE_FLOORS; floorIndex += 1) {
			const nodeCount = randomInt(MIN_NODES_PER_FLOOR, MAX_NODES_PER_FLOOR + 1);
			floors.push({
				index: floorIndex,
				nodes: Array.from({ length: nodeCount }, (_, nodeIndex) => ({
					id: `floor-${floorIndex}-node-${nodeIndex}`,
					type: this.getNodeType(floorIndex, nodeIndex),
					x: this.getHorizontalPosition(nodeIndex, nodeCount),
					nextNodeIds: [],
				})),
			});
		}

		const bossNode: MapNode = {
			id: `floor-${PLAYABLE_FLOORS + 1}-node-0`,
			type: 'BOSS',
			x: 50,
			nextNodeIds: [],
		};
		floors.push({ index: PLAYABLE_FLOORS + 1, nodes: [bossNode] });

		for (let floorIndex = 0; floorIndex < floors.length - 1; floorIndex += 1) {
			this.connectFloors(floors[floorIndex].nodes, floors[floorIndex + 1].nodes);
		}

		return {
			mapId: randomUUID(),
			startNodeId: startNode.id,
			bossNodeId: bossNode.id,
			floors,
		};
	}

	private randomNodeType(): Exclude<MapNodeType, 'START' | 'BOSS'> {
		const totalWeight = NODE_TYPE_WEIGHTS.reduce((total, entry) => total + entry.weight, 0);
		let selection = randomInt(totalWeight);

		for (const entry of NODE_TYPE_WEIGHTS) {
			if (selection < entry.weight) {
				return entry.type;
			}
			selection -= entry.weight;
		}

		throw new Error('Não foi possível sortear o tipo da casa do mapa');
	}

	private getNodeType(floorIndex: number, nodeIndex: number): MapNodeType {
		if (floorIndex === 1) {
			return 'BATTLE';
		}

		if (nodeIndex === 0) {
			switch (floorIndex) {
				case 2:
					return 'EVENT';
				case 4:
					return 'SHOP';
				case 6:
					return 'HEAL';
			}
		}

		return this.randomNodeType();
	}

	private getHorizontalPosition(nodeIndex: number, nodeCount: number): number {
		return Math.round(((nodeIndex + 1) * 100) / (nodeCount + 1));
	}

	private connectFloors(currentFloor: MapNode[], nextFloor: MapNode[]): void {
		const links = currentFloor.map(() => new Set<number>());

		for (let targetIndex = 0; targetIndex < nextFloor.length; targetIndex += 1) {
			const sourceIndex = Math.floor((targetIndex * currentFloor.length) / nextFloor.length);
			links[sourceIndex].add(targetIndex);
		}

		for (let sourceIndex = 0; sourceIndex < currentFloor.length; sourceIndex += 1) {
			const targetIndex = Math.floor((sourceIndex * nextFloor.length) / currentFloor.length);
			links[sourceIndex].add(targetIndex);

			if (nextFloor.length > 1 && randomInt(100) < 35) {
				links[sourceIndex].add((targetIndex + 1) % nextFloor.length);
			}
		}

		currentFloor.forEach((node, sourceIndex) => {
			node.nextNodeIds = [...links[sourceIndex]].map((targetIndex) => nextFloor[targetIndex].id);
		});
	}
}
