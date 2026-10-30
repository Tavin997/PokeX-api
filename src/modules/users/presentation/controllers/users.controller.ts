import {
	Body,
	Controller,
	Delete,
	Get,
	Param,
	ParseIntPipe,
	Post,
	Req,
	UseGuards,
} from '@nestjs/common';
import { AddPokemonToPartyUseCase } from '../../application/use-cases/add-pokemon-to-party.use-case';
import { AssignStarterPokemonUseCase } from '../../application/use-cases/assign-starter-pokemon.use-case';
import { CapturePokemonUseCase } from '../../application/use-cases/capture-pokemon.use-case';
import { GetUserPartyUseCase } from '../../application/use-cases/get-user-party.use-case';
import { RemovePokemonFromPartyUseCase } from '../../application/use-cases/remove-pokemon-from-party.use-case';
import { GetUserPokemonUseCase } from '../../application/use-cases/get-user-pokemon.use-case';
import { GetUserPokedexUseCase } from '../../application/use-cases/get-user-pokedex.use-case';
import { GetUserProfileUseCase } from '../../application/use-cases/get-user-profile.use-case';
import { AuthenticatedUser, JwtAuthGuard } from '../../../../shared/guards/jwt-auth.guard';
import { AssignStarterPokemonDto } from '../dto/assign-starter-pokemon.dto';

@Controller('users/me')
export class UsersController {
	constructor(
		private readonly assignStarterPokemonUseCase: AssignStarterPokemonUseCase,
		private readonly getUserPokemonUseCase: GetUserPokemonUseCase,
		private readonly getUserPartyUseCase: GetUserPartyUseCase,
		private readonly getUserProfileUseCase: GetUserProfileUseCase,
		private readonly getUserPokedexUseCase: GetUserPokedexUseCase,
		private readonly capturePokemonUseCase: CapturePokemonUseCase,
		private readonly addPokemonToPartyUseCase: AddPokemonToPartyUseCase,
		private readonly removePokemonFromPartyUseCase: RemovePokemonFromPartyUseCase,
	) {}

	@Get()
	@UseGuards(JwtAuthGuard)
	getProfile(@Req() request: { user: AuthenticatedUser }) {
		return this.getUserProfileUseCase.execute(request.user.sub);
	}

	@Get('pokemon')
	@UseGuards(JwtAuthGuard)
	getPokemon(@Req() request: { user: AuthenticatedUser }) {
		return this.getUserPokemonUseCase.execute(request.user.sub);
	}

	@Get('party')
	@UseGuards(JwtAuthGuard)
	getParty(@Req() request: { user: AuthenticatedUser }) {
		return this.getUserPartyUseCase.execute(request.user.sub);
	}

	@Get('pokedex')
	@UseGuards(JwtAuthGuard)
	getPokedex(@Req() request: { user: AuthenticatedUser }) {
		return this.getUserPokedexUseCase.execute(request.user.sub);
	}

	@Post('capture/:pokemonId')
	@UseGuards(JwtAuthGuard)
	capturePokemon(
		@Req() request: { user: AuthenticatedUser },
		@Param('pokemonId', ParseIntPipe) pokemonId: number,
	) {
		return this.capturePokemonUseCase.execute(request.user.sub, pokemonId);
	}

	@Post('party/:userPokemonId')
	@UseGuards(JwtAuthGuard)
	addPokemonToParty(
		@Req() request: { user: AuthenticatedUser },
		@Param('userPokemonId') userPokemonId: string,
	) {
		return this.addPokemonToPartyUseCase.execute(request.user.sub, userPokemonId);
	}

	@Delete('party/:userPokemonId')
	@UseGuards(JwtAuthGuard)
	removePokemonFromParty(
		@Req() request: { user: AuthenticatedUser },
		@Param('userPokemonId') userPokemonId: string,
	) {
		return this.removePokemonFromPartyUseCase.execute(request.user.sub, userPokemonId);
	}

	@Post('starter-pokemon')
	@UseGuards(JwtAuthGuard)
	assignStarterPokemon(
		@Req() request: { user: AuthenticatedUser },
		@Body() body: AssignStarterPokemonDto,
	) {
		return this.assignStarterPokemonUseCase.execute(request.user.sub, body.pokemonId);
	}
}