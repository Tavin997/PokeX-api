import { MapFloor, MapNode } from '../../domain/entities/roguelike-map.entity';

export class RoguelikeMapDto {
	mapId!: string;
	startNodeId!: string;
	bossNodeId!: string;
	floors!: MapFloor[];
}

export class EncounterMoveDto {
	id!: number;
	name!: string;
	power!: number | null;
	accuracy!: number | null;
	pp!: number | null;
	type!: string;
	damageClass!: string;
}

export class BattlePokemonDto {
	id!: number;
	name!: string;
	frontSpriteUrl!: string | null;
	backSpriteUrl!: string | null;
	types!: unknown;
	stats!: unknown;
	moves!: EncounterMoveDto[];
}

export class EnterMapNodeResponseDto {
	mapId!: string;
	node!: MapNode;
	encounter!: BattlePokemonDto | null;
}

export class MapProgressDto {
	mapId!: string;
	currentNodeId!: string | null;
	visitedNodeIds!: string[];
	availableNodeIds!: string[];
	captureAvailable!: boolean;
	capturePokemonId!: number | null;
}
