import { GenerateRoguelikeMapUseCase } from '../src/modules/rooms/application/use-cases/generate-roguelike-map.use-case';

describe('roguelike map generation', () => {
	it('creates a connected ten-floor map with all required node types and a boss', () => {
		const map = new GenerateRoguelikeMapUseCase().execute();
		const floors = map.floors;
		const nodes = floors.flatMap((floor) => floor.nodes);
		const nodesById = new Map(nodes.map((node) => [node.id, node]));

		expect(floors).toHaveLength(12);
		expect(floors.map((floor) => floor.index)).toEqual(
			Array.from({ length: 12 }, (_, index) => index),
		);
		expect(floors[0].nodes).toEqual([
			expect.objectContaining({ id: map.startNodeId, type: 'START', x: 50 }),
		]);
		expect(floors[11].nodes).toEqual([
			expect.objectContaining({ id: map.bossNodeId, type: 'BOSS', x: 50 }),
		]);

		for (const type of ['BATTLE', 'EVENT', 'SHOP', 'HEAL', 'BOSS']) {
			expect(nodes.some((node) => node.type === type)).toBe(true);
		}

		for (const floor of floors.slice(1, 11)) {
			expect(floor.nodes.length).toBeGreaterThanOrEqual(2);
			expect(floor.nodes.length).toBeLessThanOrEqual(4);
		}

		for (let floorIndex = 0; floorIndex < floors.length - 1; floorIndex += 1) {
			const nextFloorIds = new Set(floors[floorIndex + 1].nodes.map((node) => node.id));

			for (const node of floors[floorIndex].nodes) {
				expect(node.nextNodeIds.length).toBeGreaterThan(0);
				expect(node.nextNodeIds.every((id) => nextFloorIds.has(id))).toBe(true);
			}

			for (const nextNode of floors[floorIndex + 1].nodes) {
				expect(
					floors[floorIndex].nodes.some((node) => node.nextNodeIds.includes(nextNode.id)),
				).toBe(true);
			}
		}

		const reached = new Set<string>([map.startNodeId]);
		const pending = [map.startNodeId];
		while (pending.length > 0) {
			const node = nodesById.get(pending.pop()!);
			expect(node).toBeDefined();
			for (const nextNodeId of node!.nextNodeIds) {
				if (!reached.has(nextNodeId)) {
					reached.add(nextNodeId);
					pending.push(nextNodeId);
				}
			}
		}

		expect(reached.size).toBe(nodes.length);
		expect(reached.has(map.bossNodeId)).toBe(true);
		expect(map.mapId).toEqual(expect.any(String));
	});

	it('generates a different map id for every request', () => {
		const generator = new GenerateRoguelikeMapUseCase();

		expect(generator.execute().mapId).not.toBe(generator.execute().mapId);
	});
});
