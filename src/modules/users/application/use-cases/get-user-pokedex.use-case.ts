import { Injectable } from '@nestjs/common';
import { UsersRepository } from '../../domain/repositories/users.repository';

@Injectable()
export class GetUserPokedexUseCase {
	constructor(private readonly usersRepository: UsersRepository) {}

	execute(userId: string) {
		return this.usersRepository.findPokedex(userId);
	}
}
