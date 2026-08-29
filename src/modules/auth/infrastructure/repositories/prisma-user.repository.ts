import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { UserRepository } from '../../domain/repositories/user.repository';

@Injectable()
export class PrismaUserRepository implements UserRepository {
	constructor(private readonly prisma: PrismaService) {}

	findByUsername(username: string): Promise<User | null> {
		return this.prisma.user.findUnique({ where: { username } });
	}

	findByEmail(email: string): Promise<User | null> {
		return this.prisma.user.findUnique({ where: { email } });
	}

	findByUsernameAndEmail(username: string, email: string): Promise<User | null> {
		return this.prisma.user.findFirst({
			where: { username, email },
		});
	}

	create(data: {
		username: string;
		email: string;
		passwordHash: string;
	}): Promise<User> {
		return this.prisma.user.create({ data });
	}
}
