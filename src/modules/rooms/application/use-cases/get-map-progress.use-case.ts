import { UserMapProgress } from '@prisma/client';
import {
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { CampaignPerks, readCampaignPerks, readShopOffer } from '../../domain/entities/campaign-perks.entity';
import { isRoguelikeMap, RoguelikeMap } from '../../domain/entities/roguelike-map.entity';
import { ShopOfferResponse } from './enter-map-node.use-case';
import { BallCounts, UserMapRepository } from '../../domain/repositories/user-map.repository';

export interface MapProgressResponse extends BallCounts {
	mapId: string;
	currentNodeId: string | null;
	visitedNodeIds: string[];
	availableNodeIds: string[];
	captureAvailable: boolean;
	capturePokemonId: number | null;
	// Level of the Pokémon offered for capture (the one just defeated).
	captureLevel: number | null;
	// (BallCounts) Balls for capture attempts: the campaign's plus the bag's.
	// Shop perks that last until the campaign ends.
	perks: CampaignPerks;
	// The offer of the SHOP node the player is on.
	shop: ShopOfferResponse | null;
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
				captureLevel: null,
				...await this.campaignItems(userId, progress),
				shop: null,
			};
		}
		const currentNode = this.findNode(map, progress.currentNodeId);
		if (!currentNode) {
			throw new InternalServerErrorException('O progresso aponta para uma casa inexistente');
		}

		const offer = readShopOffer(progress.shopOffer);
		return {
			mapId: map.mapId,
			currentNodeId: progress.currentNodeId,
			visitedNodeIds: progress.visitedNodeIds,
			availableNodeIds: currentNode.nextNodeIds,
			captureAvailable: progress.pendingCapturePokemonId !== null,
			capturePokemonId: progress.pendingCapturePokemonId,
			captureLevel: progress.pendingCapturePokemonId === null ? null : progress.pendingCaptureLevel,
			...await this.campaignItems(userId, progress),
			shop: offer && offer.nodeId === progress.currentNodeId ? { options: offer.options, chosen: offer.chosen } : null,
		};
	}

	private async campaignItems(userId: string, progress: UserMapProgress) {
		return {
			...await this.userMapRepository.findBallCounts(userId),
			perks: readCampaignPerks(progress.perks),
		};
	}

	private findNode(map: RoguelikeMap, nodeId: string) {
		return map.floors.flatMap((floor) => floor.nodes).find((node) => node.id === nodeId);
	}
}
