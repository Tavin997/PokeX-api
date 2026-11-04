import { PokemonRarity } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MapFloor, MapNode } from '../../domain/entities/roguelike-map.entity';

export class RoguelikeMapDto {
	mapId!: string;
	gym?: number;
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
	rarity!: PokemonRarity;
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
	shop!: { options: string[]; chosen: string | null } | null;
}

export class MapProgressDto {
	mapId!: string;
	currentNodeId!: string | null;
	visitedNodeIds!: string[];
	availableNodeIds!: string[];
	captureAvailable!: boolean;
	capturePokemonId!: number | null;
	pokeBalls!: number;
	greatBalls!: number;
	masterBalls!: number;
	perks!: Record<string, boolean | number>;
	shop!: { options: string[]; chosen: string | null } | null;
}

export class CreateMapDto {
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(8)
	gym?: number;
}
