import {
	CanActivate,
	ExecutionContext,
	Injectable,
	UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export type AuthenticatedUser = {
	sub: string;
	username: string;
	email: string;
};

@Injectable()
export class JwtAuthGuard {
	constructor(private readonly jwtService: JwtService) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const request = context.switchToHttp().getRequest<{
			headers: { authorization?: string };
			user?: AuthenticatedUser;
		}>();
		const authorization = request.headers.authorization;
		const [scheme, token] = authorization?.split(' ') ?? [];

		if (scheme !== 'Bearer' || !token) {
			throw new UnauthorizedException('Token não informado');
		}

		try {
			request.user = await this.jwtService.verifyAsync<AuthenticatedUser>(token);
			return true;
		} catch {
			throw new UnauthorizedException('Token inválido ou expirado');
		}
	}
}