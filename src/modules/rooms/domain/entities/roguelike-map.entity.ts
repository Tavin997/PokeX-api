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
	startNodeId: string;
	bossNodeId: string;
	floors: MapFloor[];
}
