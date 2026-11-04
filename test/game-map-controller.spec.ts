import { ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AbandonUserMapUseCase } from '../src/modules/rooms/application/use-cases/abandon-user-map.use-case';
import { CompleteUserMapUseCase } from '../src/modules/rooms/application/use-cases/complete-user-map.use-case';
import { DefeatUserMapUseCase } from '../src/modules/rooms/application/use-cases/defeat-user-map.use-case';
import { CreateUserMapUseCase } from '../src/modules/rooms/application/use-cases/create-user-map.use-case';
import { EnterMapNodeUseCase } from '../src/modules/rooms/application/use-cases/enter-map-node.use-case';
import { GetMapProgressUseCase } from '../src/modules/rooms/application/use-cases/get-map-progress.use-case';
import { HasPendingCampaignUseCase } from '../src/modules/rooms/application/use-cases/has-pending-campaign.use-case';
import { GetUserCampaignHistoryUseCase } from '../src/modules/rooms/application/use-cases/get-user-campaign-history.use-case';
import { GetUserMapUseCase } from '../src/modules/rooms/application/use-cases/get-user-map.use-case';
import { RoguelikeBattleUseCase } from '../src/modules/rooms/application/use-cases/roguelike-battle.use-case';
import { GameMapController } from '../src/modules/rooms/presentation/controllers/game-map.controller';
import { ListGymsUseCase } from '../src/modules/rooms/application/use-cases/list-gyms.use-case';
import { ChooseShopPerkUseCase } from '../src/modules/rooms/application/use-cases/choose-shop-perk.use-case';
import { JwtAuthGuard } from '../src/shared/guards/jwt-auth.guard';

describe('GameMapController campaign completion', () => {
	it('deletes the authenticated campaign and returns its summary', async () => {
		const execute = jest.fn().mockResolvedValue({ id: 'history-1', result: 'VICTORY', summary: { coins: 110 } });
		const moduleRef = await Test.createTestingModule({
			controllers: [GameMapController],
			providers: [
				{ provide: CreateUserMapUseCase, useValue: {} },
				{ provide: GetUserMapUseCase, useValue: {} },
				{ provide: CompleteUserMapUseCase, useValue: { execute } },
				{ provide: DefeatUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: AbandonUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetUserCampaignHistoryUseCase, useValue: { execute: jest.fn() } },
				{ provide: HasPendingCampaignUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetMapProgressUseCase, useValue: {} },
				{ provide: EnterMapNodeUseCase, useValue: {} },
				{ provide: RoguelikeBattleUseCase, useValue: {} },
				{ provide: ListGymsUseCase, useValue: {} },
				{ provide: ChooseShopPerkUseCase, useValue: {} },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: ExecutionContext) => {
					context.switchToHttp().getRequest().user = { sub: 'user-1' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		await app.init();

		try {
			const response = await app.inject({
				method: 'POST',
				url: '/game/map/complete',
			});

			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual({ id: 'history-1', result: 'VICTORY', summary: { coins: 110 } });
			expect(execute).toHaveBeenCalledWith('user-1');
		} finally {
			await app.close();
		}
	});

	it('exposes an authenticated abandon endpoint', async () => {
		const execute = jest.fn().mockResolvedValue({ id: 'history-1', result: 'VICTORY', summary: { coins: 110 } });
		const moduleRef = await Test.createTestingModule({
			controllers: [GameMapController],
			providers: [
				{ provide: CreateUserMapUseCase, useValue: {} },
				{ provide: GetUserMapUseCase, useValue: {} },
				{ provide: CompleteUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: DefeatUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: AbandonUserMapUseCase, useValue: { execute } },
				{ provide: GetUserCampaignHistoryUseCase, useValue: { execute: jest.fn() } },
				{ provide: HasPendingCampaignUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetMapProgressUseCase, useValue: {} },
				{ provide: EnterMapNodeUseCase, useValue: {} },
				{ provide: RoguelikeBattleUseCase, useValue: {} },
				{ provide: ListGymsUseCase, useValue: {} },
				{ provide: ChooseShopPerkUseCase, useValue: {} },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: ExecutionContext) => {
					context.switchToHttp().getRequest().user = { sub: 'user-1' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		await app.init();

		try {
			const response = await app.inject({
				method: 'POST',
				url: '/game/map/abandon',
			});

			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual({ id: 'history-1', result: 'VICTORY', summary: { coins: 110 } });
			expect(execute).toHaveBeenCalledWith('user-1');
		} finally {
			await app.close();
		}
	});

	it('exposes an authenticated defeat endpoint', async () => {
		const execute = jest.fn().mockResolvedValue({ id: 'history-1', result: 'VICTORY', summary: { coins: 110 } });
		const moduleRef = await Test.createTestingModule({
			controllers: [GameMapController],
			providers: [
				{ provide: CreateUserMapUseCase, useValue: {} },
				{ provide: GetUserMapUseCase, useValue: {} },
				{ provide: CompleteUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: DefeatUserMapUseCase, useValue: { execute } },
				{ provide: AbandonUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetUserCampaignHistoryUseCase, useValue: { execute: jest.fn() } },
				{ provide: HasPendingCampaignUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetMapProgressUseCase, useValue: {} },
				{ provide: EnterMapNodeUseCase, useValue: {} },
				{ provide: RoguelikeBattleUseCase, useValue: {} },
				{ provide: ListGymsUseCase, useValue: {} },
				{ provide: ChooseShopPerkUseCase, useValue: {} },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: ExecutionContext) => {
					context.switchToHttp().getRequest().user = { sub: 'user-1' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		await app.init();

		try {
			const response = await app.inject({
				method: 'POST',
				url: '/game/map/defeat',
			});

			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual({ id: 'history-1', result: 'VICTORY', summary: { coins: 110 } });
			expect(execute).toHaveBeenCalledWith('user-1');
		} finally {
			await app.close();
		}
	});

	it('returns history for the authenticated user', async () => {
		const history = [{
			id: 'history-1',
			mapId: 'map-1',
			result: 'VICTORY',
			party: [{ id: 'pokemon-1' }],
			startedAt: '2026-10-28T10:00:00.000Z',
			finishedAt: '2026-10-28T12:00:00.000Z',
		}];
		const execute = jest.fn().mockResolvedValue(history);
		const moduleRef = await Test.createTestingModule({
			controllers: [GameMapController],
			providers: [
				{ provide: CreateUserMapUseCase, useValue: {} },
				{ provide: GetUserMapUseCase, useValue: {} },
				{ provide: CompleteUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: DefeatUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: AbandonUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetUserCampaignHistoryUseCase, useValue: { execute } },
				{ provide: HasPendingCampaignUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetMapProgressUseCase, useValue: {} },
				{ provide: EnterMapNodeUseCase, useValue: {} },
				{ provide: RoguelikeBattleUseCase, useValue: {} },
				{ provide: ListGymsUseCase, useValue: {} },
				{ provide: ChooseShopPerkUseCase, useValue: {} },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: ExecutionContext) => {
					context.switchToHttp().getRequest().user = { sub: 'user-1' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		await app.init();

		try {
			const response = await app.inject({
				method: 'GET',
				url: '/game/map/history',
			});

			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual(history);
			expect(execute).toHaveBeenCalledWith('user-1');
		} finally {
			await app.close();
		}
	});

	it('checks whether the authenticated user has pending campaign progress', async () => {
		const responseBody = { hasPendingProgress: true };
		const execute = jest.fn().mockResolvedValue(responseBody);
		const moduleRef = await Test.createTestingModule({
			controllers: [GameMapController],
			providers: [
				{ provide: CreateUserMapUseCase, useValue: {} },
				{ provide: GetUserMapUseCase, useValue: {} },
				{ provide: CompleteUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: DefeatUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: AbandonUserMapUseCase, useValue: { execute: jest.fn() } },
				{ provide: GetUserCampaignHistoryUseCase, useValue: { execute: jest.fn() } },
				{ provide: HasPendingCampaignUseCase, useValue: { execute } },
				{ provide: GetMapProgressUseCase, useValue: {} },
				{ provide: EnterMapNodeUseCase, useValue: {} },
				{ provide: RoguelikeBattleUseCase, useValue: {} },
				{ provide: ListGymsUseCase, useValue: {} },
				{ provide: ChooseShopPerkUseCase, useValue: {} },
			],
		})
			.overrideGuard(JwtAuthGuard)
			.useValue({
				canActivate: (context: ExecutionContext) => {
					context.switchToHttp().getRequest().user = { sub: 'user-1' };
					return true;
				},
			})
			.compile();
		const app = moduleRef.createNestApplication<NestFastifyApplication>(
			new FastifyAdapter(),
		);
		await app.init();

		try {
			const response = await app.inject({
				method: 'GET',
				url: '/game/map/pending',
			});

			expect(response.statusCode).toBe(200);
			expect(response.json()).toEqual(responseBody);
			expect(execute).toHaveBeenCalledWith('user-1');
		} finally {
			await app.close();
		}
	});
});
