import { Injectable } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { Gym, GYMS, minimumBattles } from '../../domain/entities/gym.entity';
import {
	MapFloor,
	MapNode,
	MapNodeType,
	RoguelikeMap,
} from '../../domain/entities/roguelike-map.entity';

const MIN_NODES_PER_FLOOR = 2;
const MAX_NODES_PER_FLOOR = 4;
const BATTLE_FLOORS_BETWEEN_RESTS = 3;

const REST_NODE_WEIGHTS: Array<{ type: Exclude<MapNodeType, 'START' | 'BATTLE' | 'BOSS'>; weight: number }> = [
	{ type: 'EVENT', weight: 45 },
	{ type: 'SHOP', weight: 25 },
	{ type: 'HEAL', weight: 30 },
];

@Injectable()
export class GenerateRoguelikeMapUseCase {
	// Battle floors hold only battles, so every path crosses exactly the gym's minimum.
	// A rest floor (always with a heal option) follows every three battle floors and
	// comes right before the boss.
	execute(gym: Gym = GYMS[0]): RoguelikeMap {
		const startNode: MapNode = {
			id: 'floor-0-node-0',
			type: 'START',
			x: 50,
			nextNodeIds: [],
		};
		const floors: MapFloor[] = [{ index: 0, nodes: [startNode] }];

		const battleFloors = minimumBattles(gym);
		for (let battleFloor = 1; battleFloor <= battleFloors; battleFloor += 1) {
			floors.push(this.createFloor(floors.length, 'BATTLE'));
			const isLastBattleFloor = battleFloor === battleFloors;
			if (battleFloor % BATTLE_FLOORS_BETWEEN_RESTS === 0 || isLastBattleFloor) {
				floors.push(this.createFloor(floors.length, 'REST'));
			}
		}

		const bossNode: MapNode = {
			id: `floor-${floors.length}-node-0`,
			type: 'BOSS',
			x: 50,
			nextNodeIds: [],
		};
		floors.push({ index: floors.length, nodes: [bossNode] });

		for (let floorIndex = 0; floorIndex < floors.length - 1; floorIndex += 1) {
			this.connectFloors(floors[floorIndex].nodes, floors[floorIndex + 1].nodes);
		}

		return {
			mapId: randomUUID(),
			gym: gym.number,
			startNodeId: startNode.id,
			bossNodeId: bossNode.id,
			floors,
		};
	}

	private createFloor(index: number, kind: 'BATTLE' | 'REST'): MapFloor {
		const nodeCount = randomInt(MIN_NODES_PER_FLOOR, MAX_NODES_PER_FLOOR + 1);
		return {
			index,
			nodes: Array.from({ length: nodeCount }, (_, nodeIndex) => ({
				id: `floor-${index}-node-${nodeIndex}`,
				type: kind === 'BATTLE' ? 'BATTLE' : nodeIndex === 0 ? 'HEAL' : this.randomRestNodeType(),
				x: this.getHorizontalPosition(nodeIndex, nodeCount),
				nextNodeIds: [],
			})),
		};
	}

	private randomRestNodeType(): MapNodeType {
		const totalWeight = REST_NODE_WEIGHTS.reduce((total, entry) => total + entry.weight, 0);
		let selection = randomInt(totalWeight);

		for (const entry of REST_NODE_WEIGHTS) {
			if (selection < entry.weight) {
				return entry.type;
			}
			selection -= entry.weight;
		}

		throw new Error('Não foi possível sortear o tipo da casa do mapa');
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
