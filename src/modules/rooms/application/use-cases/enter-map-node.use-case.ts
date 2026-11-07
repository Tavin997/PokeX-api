import {
	BadRequestException,
	ConflictException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import {
	PokemonBattleEncounter,
	PokemonRepository,
	wildMoves,
} from '../../../pokemon/domain/repositories/pokemon.repository';
import { isAbleToBattle } from '../../../users/domain/entities/pokemon-health';
import { UserMapRepository } from '../../domain/repositories/user-map.repository';
import { PokemonRarity } from '@prisma/client';
import {
	CampaignPerks,
	drawShopOffer,
	readCampaignPerks,
	readShopOffer,
	ShopOffer,
} from '../../domain/entities/campaign-perks.entity';
import { encounterLevel, topPartyLevel } from '../../domain/entities/encounter-level';
import { EncounterNodeType, pickEncounterSpecies } from '../../domain/entities/encounter-rules';
import { Gym } from '../../domain/entities/gym.entity';
import {
	getMapGym,
	isRoguelikeMap,
	MapNode,
	RoguelikeMap,
} from '../../domain/entities/roguelike-map.entity';

interface BattleMoveResponse {
	id: number;
	name: string;
	power: number | null;
	accuracy: number | null;
	pp: number | null;
	type: string;
	damageClass: string;
}

interface BattlePokemonResponse {
	id: number;
	name: string;
	rarity: PokemonRarity;
	frontSpriteUrl: string | null;
	backSpriteUrl: string | null;
	types: unknown;
	stats: unknown;
	level: number;
	moves: BattleMoveResponse[];
}

// The perks a SHOP node offers (`chosen` stays null until the player takes one).
export type ShopOfferResponse = Pick<ShopOffer, 'options' | 'chosen'>;

export interface EnterMapNodeResponse {
	mapId: string;
	node: MapNode;
	encounter: BattlePokemonResponse | null;
	shop: ShopOfferResponse | null;
}

@Injectable()
export class EnterMapNodeUseCase {
	constructor(
		private readonly userMapRepository: UserMapRepository,
		private readonly pokemonRepository: PokemonRepository,
	) {}

	async execute(
		userId: string,
		nodeId: string,
	): Promise<EnterMapNodeResponse> {
		const progress = await this.userMapRepository.findByUserId(userId);
		if (!progress) {
			throw new NotFoundException('A campanha ainda não foi iniciada');
		}
		if (!isRoguelikeMap(progress.mapData)) {
			throw new InternalServerErrorException('O mapa salvo para esta campanha é inválido');
		}
		const map = progress.mapData;
		const node = this.findNode(map, nodeId);
		if (!node) {
			throw new NotFoundException('Casa não encontrada neste mapa');
		}

		if (progress.currentNodeId === null) {
			if (node.id !== map.startNodeId) {
				throw new BadRequestException('A jornada deve começar pela casa inicial');
			}

			const started = await this.userMapRepository.startProgress(userId, node.id);
			if (!started) {
				throw new ConflictException('O progresso do mapa foi atualizado em outra requisição');
			}
			return { mapId: map.mapId, node, encounter: null, shop: null };
		}

		if (progress.currentNodeId === node.id) {
			// Encounters saved before levels were stored fall back to the current rule.
			const encounter = progress.activeEncounterPokemonId === null
				? null
				: await this.findEncounter(
					progress.activeEncounterPokemonId,
					progress.activeEncounterLevel ??
						encounterLevel(map, node.id, topPartyLevel(await this.userMapRepository.findParty(userId))),
				);
			const offer = readShopOffer(progress.shopOffer);
			const shop = offer && offer.nodeId === node.id ? { options: offer.options, chosen: offer.chosen } : null;
			return { mapId: map.mapId, node, encounter, shop };
		}

		if (progress.activeBattleData !== null || progress.activeEncounterPokemonId !== null) {
			throw new BadRequestException('Conclua o encontro atual antes de avançar no mapa');
		}

		if (progress.visitedNodeIds.includes(node.id)) {
			throw new BadRequestException('Esta casa já foi visitada');
		}

		const currentNode = this.findNode(map, progress.currentNodeId);
		if (!currentNode?.nextNodeIds.includes(node.id)) {
			throw new BadRequestException('A casa selecionada não está conectada à posição atual');
		}

		const party = await this.userMapRepository.findParty(userId);
		if (!party.some(isAbleToBattle)) {
			throw new BadRequestException(
				'A party não possui Pokémon em condições de lutar; encerre a campanha como derrota',
			);
		}

		// The Rare Incense boosts the next encounters, one per node with a wild Pokémon.
		const perks = readCampaignPerks(progress.perks);
		const incense = this.isEncounterNode(node.type) && (perks.rareIncenseEncounters ?? 0) > 0;
		const level = encounterLevel(map, node.id, topPartyLevel(party));
		const encounter = this.isEncounterNode(node.type)
			? await this.getRandomEncounter(getMapGym(map), node.type, incense, level)
			: null;
		const shopOffer: ShopOffer | null = node.type === 'SHOP'
			? { nodeId: node.id, options: drawShopOffer(perks), chosen: null }
			: null;

		const updated = await this.userMapRepository.advanceProgress(
			userId,
			progress.currentNodeId,
			node.id,
			[...progress.visitedNodeIds, node.id],
			encounter?.id ?? null,
			node.type === 'HEAL',
			{
				shopOffer,
				...(incense ? { perks: this.spendIncense(perks) } : {}),
				...(encounter ? { encounterLevel: level } : {}),
			},
		);
		if (!updated) {
			throw new ConflictException('O progresso do mapa foi atualizado em outra requisição');
		}

		return {
			mapId: map.mapId,
			node,
			encounter,
			shop: shopOffer ? { options: shopOffer.options, chosen: null } : null,
		};
	}

	private spendIncense({ rareIncenseEncounters, ...perks }: CampaignPerks): CampaignPerks {
		const left = (rareIncenseEncounters ?? 0) - 1;
		return left > 0 ? { ...perks, rareIncenseEncounters: left } : perks;
	}

	private findNode(map: RoguelikeMap, nodeId: string): MapNode | undefined {
		return map.floors.flatMap((floor) => floor.nodes).find((node) => node.id === nodeId);
	}

	private isEncounterNode(type: MapNode['type']): type is EncounterNodeType {
		return type === 'BATTLE' || type === 'EVENT' || type === 'BOSS';
	}

	private async getRandomEncounter(
		gym: Gym,
		nodeType: EncounterNodeType,
		incense: boolean,
		level: number,
	): Promise<BattlePokemonResponse> {
		const candidates = await this.pokemonRepository.findEncounterCandidates();
		const pokemonId = pickEncounterSpecies(candidates, gym, nodeType, incense);
		const pokemon = pokemonId === null
			? null
			: await this.pokemonRepository.findBattleEncounterById(pokemonId);
		if (!pokemon) {
			throw new InternalServerErrorException('Não há Pokémon disponíveis para criar um encontro');
		}
		return this.toBattlePokemonResponse(pokemon, level);
	}

	private async findEncounter(pokemonId: number, level: number): Promise<BattlePokemonResponse> {
		const pokemon = await this.pokemonRepository.findBattleEncounterById(pokemonId);
		if (!pokemon) {
			throw new InternalServerErrorException('O Pokémon do encontro salvo não existe');
		}
		return this.toBattlePokemonResponse(pokemon, level);
	}

	// `moves`: the ones it uses at this level (the last four its species learns).
	private toBattlePokemonResponse(pokemon: PokemonBattleEncounter, level: number): BattlePokemonResponse {
		const moves = wildMoves(pokemon, level);
		if (moves.length === 0) {
			throw new InternalServerErrorException(`Pokémon ${pokemon.name} não possui golpes para o encontro`);
		}

		return {
			id: pokemon.id,
			name: pokemon.name,
			rarity: pokemon.rarity,
			frontSpriteUrl: pokemon.frontSpriteUrl,
			backSpriteUrl: pokemon.backSpriteUrl,
			types: pokemon.types,
			stats: pokemon.stats,
			level,
			moves: moves.map((move) => ({
				id: move.id,
				name: move.name,
				power: move.power,
				accuracy: move.accuracy,
				pp: move.pp,
				type: move.type,
				damageClass: move.damageClass,
			})),
		};
	}
}
