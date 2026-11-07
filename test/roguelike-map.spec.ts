import { GenerateRoguelikeMapUseCase } from '../src/modules/rooms/application/use-cases/generate-roguelike-map.use-case';
import { encounterLevel, topPartyLevel } from '../src/modules/rooms/domain/entities/encounter-level';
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
		'puts exactly the minimum battles of gym %i on every path of the map',
		(_, gym) => {
			const map = new GenerateRoguelikeMapUseCase().execute(gym);

			const battles = 10 + (gym.number - 1) * 2;
			expect(countBattlesOnEveryPath(map)).toEqual({ min: battles, max: battles });
		},
	);

	it('generates a different map id for every request', () => {
		const generator = new GenerateRoguelikeMapUseCase();

		expect(generator.execute().mapId).not.toBe(generator.execute().mapId);
	});
});

describe('campaign encounter levels', () => {
	const levelsOf = (gymNumber: number, topLevel: number) => {
		const map = new GenerateRoguelikeMapUseCase().execute(GYMS[gymNumber - 1]);
		const battleFloors = map.floors.filter(({ nodes }) => nodes.every(({ type }) => type === 'BATTLE'));
		return {
			first: encounterLevel(map, battleFloors[0].nodes[0].id, topLevel),
			last: encounterLevel(map, battleFloors[battleFloors.length - 1].nodes[0].id, topLevel),
			boss: encounterLevel(map, map.bossNodeId, topLevel),
		};
	};

	it('spreads the gym band over the map and puts the boss at its own level', () => {
		expect(levelsOf(1, 100)).toEqual({ first: 3, last: 12, boss: 14 });
		expect(levelsOf(8, 100)).toEqual({ first: 43, last: 50, boss: 55 });
	});

	it('never puts a wild Pokémon more than 2 levels (the boss 4) above the strongest party member', () => {
		expect(levelsOf(3, 15)).toEqual({ first: 17, last: 17, boss: 19 });
	});

	it('takes the strongest party member as the reference', () => {
		expect(topPartyLevel([{ level: 5 }, { level: 12 }, { level: 7 }])).toBe(12);
	});
});
