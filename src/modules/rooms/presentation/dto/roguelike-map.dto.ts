import { MapFloor } from '../../domain/entities/roguelike-map.entity';

export class RoguelikeMapDto {
	mapId!: string;
	startNodeId!: string;
	bossNodeId!: string;
	floors!: MapFloor[];
}
