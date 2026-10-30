import { Injectable } from '@nestjs/common';
import { UsersRepository } from '../../domain/repositories/users.repository';
import { PokedexEntryDto } from '../../presentation/dto/user-pokemon.dto';

@Injectable()
export class GetUserPokedexUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	execute(userId: string): Promise<PokedexEntryDto[]> {
		return this.usersRepository.findPokedex(userId).then((entries) =>
			entries.map((entry) => Object.assign(new PokedexEntryDto(), entry)),
		);
	}
}
