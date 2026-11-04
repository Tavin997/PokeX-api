import {
	BadRequestException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { CampaignPerks, readCampaignPerks, ShopPerk } from '../../domain/entities/campaign-perks.entity';
import {
	BallCounts,
	LearnedMoveEvent,
	PokemonEvolutionEvent,
	UserMapRepository,
} from '../../domain/repositories/user-map.repository';

// What the campaign has after the choice (balls: campaign + bag); `evolutions` and `learnedMoves`
// come from a Rare Candy.
export interface ShopPerkChoiceResponse extends BallCounts {
	perk: ShopPerk;
	perks: CampaignPerks;
	evolutions: PokemonEvolutionEvent[];
	learnedMoves: LearnedMoveEvent[];
}

@Injectable()
export class ChooseShopPerkUseCase {
	constructor(private readonly userMapRepository: UserMapRepository) {}

	async execute(userId: string, perk: ShopPerk, userPokemonId: string | null): Promise<ShopPerkChoiceResponse> {
		const progress = await this.userMapRepository.findByUserId(userId);
		if (!progress?.currentNodeId) {
			throw new NotFoundException('A campanha ainda não foi iniciada');
		}
		const result = await this.userMapRepository.choosePerk(userId, progress.currentNodeId, perk, userPokemonId);
		switch (result.status) {
			case 'APPLIED':
				return {
					perk,
					...await this.userMapRepository.findBallCounts(userId),
					perks: readCampaignPerks(result.progress.perks),
					evolutions: result.evolutions,
					learnedMoves: result.learnedMoves,
				};
			case 'UNAVAILABLE':
				throw new BadRequestException('Não há loja aberta na casa atual');
			case 'ALREADY_CHOSEN':
				throw new BadRequestException('Você já escolheu uma vantagem nesta loja');
			case 'NOT_OFFERED':
				throw new BadRequestException('Essa vantagem não está à venda nesta loja');
			case 'POKEMON_REQUIRED':
				throw new BadRequestException('Escolha o Pokémon da equipe que vai receber o Doce Raro');
			case 'POKEMON_NOT_IN_PARTY':
				throw new NotFoundException('Pokémon não encontrado na party');
			case 'MAX_LEVEL':
				throw new BadRequestException('Esse Pokémon já está no nível máximo');
			default:
				throw new InternalServerErrorException('Não foi possível aplicar a vantagem');
		}
	}
}
