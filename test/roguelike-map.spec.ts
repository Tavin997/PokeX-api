import { GenerateRoguelikeMapUseCase } from '../src/modules/rooms/application/use-cases/generate-roguelike-map.use-case';
import { GYMS } from '../src/modules/rooms/domain/entities/gym.entity';
import { MapNode, RoguelikeMap } from '../src/modules/rooms/domain/entities/roguelike-map.entity';

function countBattlesOnEveryPath(map: RoguelikeMap): { min: number; max: number } {
	const nodes = new Map(map.floors.flatMap(({ nodes: floorNodes }) => floorNodes).map((node) => [node.id, node]));
	const memo = new Map<string, { min: number; max: number }>();
	const visit = (node: MapNode): { min: number; max: number } => {
		const cached = memo.get(node.id);
		if (cached) {
			return cached;
		}
		const own = node.type === 'BATTLE' ? 1 : 0;
		const next = node.nextNodeIds.map((id) => visit(nodes.get(id)!));
		const result = next.length === 0
			? { min: own, max: own }
			: {
				min: own + Math.min(...next.map(({ min }) => min)),
				max: own + Math.max(...next.map(({ max }) => max)),
			};
		memo.set(node.id, result);
		return result;
	};
	return visit(nodes.get(map.startNodeId)!);
}

describe('gym campaign map generation', () => {
	it('creates a connected map ending in the boss with only battles on battle floors', () => {
		const map = new GenerateRoguelikeMapUseCase().execute(GYMS[0]);
		const floors = map.floors;
		const nodes = floors.flatMap((floor) => floor.nodes);
		const nodesById = new Map(nodes.map((node) => [node.id, node]));

		expect(map.gym).toBe(1);
		expect(floors.map((floor) => floor.index)).toEqual(floors.map((_, index) => index));
		expect(floors[0].nodes).toEqual([expect.objectContaining({ id: map.startNodeId, type: 'START' })]);
		expect(floors[floors.length - 1].nodes).toEqual([
			expect.objectContaining({ id: map.bossNodeId, type: 'BOSS' }),
		]);
		for (const floor of floors.slice(1, -1)) {
			expect(floor.nodes.length).toBeGreaterThanOrEqual(2);
			expect(floor.nodes.length).toBeLessThanOrEqual(4);
			const types = new Set(floor.nodes.map(({ type }) => type));
			if (types.has('BATTLE')) {
				expect(types).toEqual(new Set(['BATTLE']));
			} else {
				expect(floor.nodes[0].type).toBe('HEAL');
			}
		}
		expect(floors[floors.length - 2].nodes[0].type).toBe('HEAL');

		const reached = new Set<string>([map.startNodeId]);
		const pending = [map.startNodeId];
		while (pending.length > 0) {
			for (const nextNodeId of nodesById.get(pending.pop()!)!.nextNodeIds) {
				if (!reached.has(nextNodeId)) {
					reached.add(nextNodeId);
					pending.push(nextNodeId);
				}
			}
		}
		expect(reached.size).toBe(nodes.length);
	});

	it.each(GYMS.map((gym) => [gym.number, gym]))(
		'puts exactly %i0 battles on every path of the gym map',
		(_, gym) => {
			const map = new GenerateRoguelikeMapUseCase().execute(gym);

			expect(countBattlesOnEveryPath(map)).toEqual({ min: gym.number * 10, max: gym.number * 10 });
		},
	);

	it('generates a different map id for every request', () => {
		const generator = new GenerateRoguelikeMapUseCase();

		expect(generator.execute().mapId).not.toBe(generator.execute().mapId);
	});
});
