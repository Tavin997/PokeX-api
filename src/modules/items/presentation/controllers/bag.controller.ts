import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseIntPipe,
	Post,
	Put,
	Req,
	UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser, JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { GetBagUseCase } from '../../application/use-cases/get-bag.use-case';
import { SetHeldItemUseCase } from '../../application/use-cases/set-held-item.use-case';
import { UseItemUseCase } from '../../application/use-cases/use-item.use-case';
import { SetHeldItemDto, UseItemDto } from '../dto/items.dto';

@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class BagController {
	constructor(
		private readonly getBagUseCase: GetBagUseCase,
		private readonly useItemUseCase: UseItemUseCase,
		private readonly setHeldItemUseCase: SetHeldItemUseCase,
	) {}

	@Get('items')
	getBag(@Req() request: { user: AuthenticatedUser }) {
		return this.getBagUseCase.execute(request.user.sub);
	}

	@Post('items/:itemId/use')
	@HttpCode(HttpStatus.OK)
	useItem(
		@Req() request: { user: AuthenticatedUser },
		@Param('itemId', ParseIntPipe) itemId: number,
		@Body() body: UseItemDto,
	) {
		return this.useItemUseCase.execute(request.user.sub, itemId, body.userPokemonId);
	}

	@Put('pokemon/:userPokemonId/held-item')
	setHeldItem(
		@Req() request: { user: AuthenticatedUser },
		@Param('userPokemonId') userPokemonId: string,
		@Body() body: SetHeldItemDto,
	) {
		return this.setHeldItemUseCase.execute(request.user.sub, userPokemonId, body.itemId);
	}

	@Delete('pokemon/:userPokemonId/held-item')
	removeHeldItem(
		@Req() request: { user: AuthenticatedUser },
		@Param('userPokemonId') userPokemonId: string,
	) {
		return this.setHeldItemUseCase.execute(request.user.sub, userPokemonId, null);
	}
}
