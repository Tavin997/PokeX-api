import { User } from '@prisma/client';

export abstract class UserRepository {
	abstract findByUsername(username: string): Promise<User | null>;

	abstract findByEmail(email: string): Promise<User | null>;

	abstract findByUsernameAndEmail(
		username: string,
		email: string,
	): Promise<User | null>;

	abstract create(data: {
		username: string;
		email: string;
		passwordHash: string;
	}): Promise<User>;
}
