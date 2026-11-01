import {
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { isRoguelikeMap, RoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';

export interface MapProgressResponse {
	mapId: string;
	currentNodeId: string | null;
	visitedNodeIds: string[];
	availableNodeIds: string[];
	captureAvailable: boolean;
	capturePokemonId: number | null;
}

@Injectable()
export class GetMapProgressUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string): Promise<MapProgressResponse> {
		const progress = await this.userMapRepository.findByUserId(userId);
		if (!progress) {
			throw new NotFoundException('A campanha ainda não foi iniciada');
		}
		if (!isRoguelikeMap(progress.mapData)) {
			throw new InternalServerErrorException('O mapa salvo para esta campanha é inválido');
		}

		const map = progress.mapData;
		if (progress.currentNodeId === null) {
			return {
				mapId: map.mapId,
				currentNodeId: null,
				visitedNodeIds: [],
				availableNodeIds: [map.startNodeId],
				captureAvailable: false,
				capturePokemonId: null,
			};
		}
		const currentNode = this.findNode(map, progress.currentNodeId);
		if (!currentNode) {
			throw new InternalServerErrorException('O progresso aponta para uma casa inexistente');
		}

		return {
			mapId: map.mapId,
			currentNodeId: progress.currentNodeId,
			visitedNodeIds: progress.visitedNodeIds,
			availableNodeIds: currentNode.nextNodeIds,
			captureAvailable: progress.pendingCapturePokemonId !== null,
			capturePokemonId: progress.pendingCapturePokemonId,
		};
	}

	private findNode(map: RoguelikeMap, nodeId: string) {
		return map.floors.flatMap((floor) => floor.nodes).find((node) => node.id === nodeId);
	}
}
