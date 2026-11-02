import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import {
	OnlineBattleUseCase,
	toOnlineBattleView,
} from '../src/modules/rooms/application/use-cases/online-battle.use-case';
import { OnlineBattle } from '../src/modules/rooms/domain/entities/online-battle.entity';
import { RoomRepository } from '../src/modules/rooms/domain/repositories/room.repository';
import { RoomsGateway } from '../src/modules/rooms/presentation/gateways/rooms.gateway';

function createPartyPokemon(id: string, speed: number, power: number, currentHp: number | null = null) {
	return {
		id,
		userId: 'owner',
		pokemonId: 25,
		inParty: true,
		partySlot: 1,
		experience: 0,
		level: 1,
		currentHp,
		pokemon: {
			id: 25,
			name: `pokemon-${id}`,
			frontSpriteUrl: null,
			backSpriteUrl: null,
			types: ['electric'],
			stats: [
				{ name: 'hp', baseStat: 1 },
				{ name: 'attack', baseStat: 100 },
				{ name: 'defense', baseStat: 50 },
				{ name: 'special-attack', baseStat: 100 },
				{ name: 'special-defense', baseStat: 50 },
				{ name: 'speed', baseStat: speed },
			],
			moves: Array.from({ length: 6 }, (_, index) => ({
				move: {
					id: index + 1,
					name: `move-${index + 1}`,
					power,
					accuracy: 100,
					pp: 5,
					type: 'normal',
					damageClass: 'physical',
				},
			})),
		},
	};
}

// In-memory room with the optimistic version check done by the real repository.
function createRoomRepository(parties: Record<string, unknown[]>) {
	const room = {
		id: 'room-1',
		code: '123456',
		status: 'IN_PROGRESS' as string,
		battleData: null as unknown,
		battleVersion: 0,
		winnerId: null as string | null,
		members: [
			{ userId: 'ash', slot: 1, user: { id: 'ash', username: 'ash' } },
			{ userId: 'misty', slot: 2, user: { id: 'misty', username: 'misty' } },
		],
	};
	const repository = {
		room,
		findByCode: jest.fn(async (code: string) =>
			code === room.code ? JSON.parse(JSON.stringify(room)) : null,
		),
		findBattleParty: jest.fn(async (userId: string) => parties[userId] ?? []),
		saveBattle: jest.fn(async (
			roomId: string,
			expectedVersion: number,
			battle: unknown,
			winnerId: string | null,
		) => {
			if (roomId !== room.id || expectedVersion !== room.battleVersion) {
				return false;
			}
			room.battleData = battle;
			room.battleVersion += 1;
			if (winnerId !== null) {
				room.status = 'FINISHED';
				room.winnerId = winnerId;
			}
			return true;
		}),
	};
	return repository;
}

function createUseCase(parties: Record<string, unknown[]>) {
	const repository = createRoomRepository(parties);
	return {
		repository,
		useCase: new OnlineBattleUseCase(repository as unknown as RoomRepository),
	};
}

describe('online battles', () => {
	it('snapshots both parties at full HP when the first Pokémon is chosen', async () => {
		const { useCase, repository } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1, 0)],
			misty: [createPartyPokemon('misty-1', 10, 1)],
		});

		const update = await useCase.selectPokemon('123456', 'ash', 'ash-1');

		expect(update.memberIds).toEqual(['ash', 'misty']);
		expect(update.battle.players[0].team[0]).toMatchObject({ currentHp: 11, maxHp: 11 });
		expect(update.battle.players[0].activeUserPokemonId).toBe('ash-1');
		expect(toOnlineBattleView(update, 'ash').status).toBe('SELECTING');
		expect(repository.saveBattle).toHaveBeenCalledWith('room-1', 0, expect.any(Object), null);
	});

	it('only accepts moves after both players choose a Pokémon', async () => {
		const { useCase } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1)],
			misty: [createPartyPokemon('misty-1', 10, 1)],
		});
		await useCase.selectPokemon('123456', 'ash', 'ash-1');

		await expect(useCase.chooseMove('123456', 'ash', 1)).rejects.toBeInstanceOf(BadRequestException);
	});

	it('resolves the turn with the campaign rules once both moves are chosen', async () => {
		const { useCase } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1)],
			misty: [createPartyPokemon('misty-1', 10, 1)],
		});
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		await useCase.selectPokemon('123456', 'misty', 'misty-1');

		const waiting = await useCase.chooseMove('123456', 'ash', 1);
		expect(waiting.battle.turn).toBe(1);
		expect(toOnlineBattleView(waiting, 'misty').opponent.moveSubmitted).toBe(true);
		await expect(useCase.chooseMove('123456', 'ash', 2)).rejects.toBeInstanceOf(BadRequestException);

		const resolved = await useCase.chooseMove('123456', 'misty', 3);
		const [ash, misty] = resolved.battle.players;
		expect(resolved.battle.turn).toBe(2);
		expect(resolved.battle.lastTurn).toMatchObject({
			turn: 1,
			firstUserId: 'ash',
			actions: [
				{ userId: 'ash', move: { id: 1 } },
				{ userId: 'misty', move: { id: 3 } },
			],
		});
		expect(ash.team[0].currentHp).toBeLessThan(11);
		expect(misty.team[0].currentHp).toBeLessThan(11);
		expect(ash.team[0].movePp['1']).toBe(4);
		expect(misty.team[0].movePp['3']).toBe(4);
		expect(ash.pendingMoveId).toBeNull();
		expect(misty.pendingMoveId).toBeNull();
	});

	it('asks for a replacement after a faint and declares the winner when no Pokémon is left', async () => {
		const { useCase, repository } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1000)],
			misty: [
				createPartyPokemon('misty-1', 10, 1),
				createPartyPokemon('misty-2', 10, 1),
			],
		});
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		await useCase.selectPokemon('123456', 'misty', 'misty-1');
		await useCase.chooseMove('123456', 'ash', 1);
		const fainted = await useCase.chooseMove('123456', 'misty', 1);

		const mistyView = toOnlineBattleView(fainted, 'misty');
		expect(mistyView.status).toBe('SELECTING');
		expect(mistyView.you.needsPokemonSelection).toBe(true);
		expect(fainted.battle.lastTurn?.actions).toHaveLength(1);
		await expect(useCase.selectPokemon('123456', 'misty', 'misty-1'))
			.rejects.toBeInstanceOf(BadRequestException);

		await useCase.selectPokemon('123456', 'misty', 'misty-2');
		await useCase.chooseMove('123456', 'misty', 1);
		const finished = await useCase.chooseMove('123456', 'ash', 1);

		expect(finished.battle.winnerUserId).toBe('ash');
		expect(toOnlineBattleView(finished, 'misty').status).toBe('FINISHED');
		expect(repository.saveBattle).toHaveBeenLastCalledWith('room-1', expect.any(Number), expect.any(Object), 'ash');
		expect(repository.room.status).toBe('FINISHED');
		await expect(useCase.chooseMove('123456', 'ash', 1)).rejects.toBeInstanceOf(BadRequestException);
	});

	it('gives the victory to the opponent on forfeit', async () => {
		const { useCase, repository } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1)],
			misty: [createPartyPokemon('misty-1', 10, 1)],
		});

		const update = await useCase.forfeit('123456', 'misty');

		expect(update.battle.winnerUserId).toBe('ash');
		expect(repository.room.winnerId).toBe('ash');
	});

	it('retries with fresh state when the other player saved first', async () => {
		const { useCase, repository } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1)],
			misty: [createPartyPokemon('misty-1', 10, 1)],
		});
		repository.saveBattle.mockResolvedValueOnce(false);

		await expect(useCase.selectPokemon('123456', 'ash', 'ash-1')).resolves.toBeDefined();
		expect(repository.findByCode).toHaveBeenCalledTimes(2);

		repository.saveBattle.mockResolvedValue(false);
		await expect(useCase.selectPokemon('123456', 'misty', 'misty-1'))
			.rejects.toBeInstanceOf(ConflictException);
	});

	it('hides the battle from users outside the room and requires both parties', async () => {
		const { useCase } = createUseCase({ ash: [createPartyPokemon('ash-1', 200, 1)] });

		await expect(useCase.get('123456', 'brock')).rejects.toBeInstanceOf(NotFoundException);
		await expect(useCase.selectPokemon('123456', 'ash', 'ash-1'))
			.rejects.toBeInstanceOf(BadRequestException);
	});

	it('does not reveal the opponent moves or bench', async () => {
		const { useCase } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1)],
			misty: [createPartyPokemon('misty-1', 10, 1), createPartyPokemon('misty-2', 10, 1)],
		});
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		const update = await useCase.selectPokemon('123456', 'misty', 'misty-1');

		const view = toOnlineBattleView(update, 'ash');
		expect(view.you.active?.moves).toHaveLength(6);
		expect(view.opponent.active).not.toHaveProperty('moves');
		expect(view.opponent).not.toHaveProperty('team');
		expect(view.opponent).toMatchObject({ pokemonAbleToBattle: 2, teamSize: 2 });
	});
});

describe('online battle gateway events', () => {
	function createGateway(useCase: Partial<Record<keyof OnlineBattleUseCase, jest.Mock>>) {
		const gateway = new RoomsGateway(
			{} as RoomRepository,
			{} as JwtService,
			useCase as unknown as OnlineBattleUseCase,
		);
		const channels: Record<string, jest.Mock> = {};
		gateway.server = {
			to: jest.fn((channel: string) => {
				channels[channel] ??= jest.fn();
				return { emit: channels[channel] };
			}),
		} as unknown as RoomsGateway['server'];
		const client = { data: { userId: 'ash' }, emit: jest.fn() } as unknown as Socket;
		return { gateway, channels, client };
	}

	const battle: OnlineBattle = {
		turn: 1,
		winnerUserId: null,
		lastTurn: null,
		players: [
			{ userId: 'ash', activeUserPokemonId: null, pendingMoveId: null, team: [] },
			{ userId: 'misty', activeUserPokemonId: null, pendingMoveId: null, team: [] },
		],
	};

	it('sends each member their own view after a move', async () => {
		const chooseMove = jest.fn().mockResolvedValue({
			roomCode: '123456',
			memberIds: ['ash', 'misty'],
			battle,
		});
		const { gateway, channels, client } = createGateway({ chooseMove });

		await gateway.chooseBattleMove(client, { code: '123456', moveId: '2' });

		expect(chooseMove).toHaveBeenCalledWith('123456', 'ash', 2);
		expect(channels['user:ash']).toHaveBeenCalledWith(
			'battle:state',
			expect.objectContaining({ you: expect.objectContaining({ userId: 'ash' }) }),
		);
		expect(channels['user:misty']).toHaveBeenCalledWith(
			'battle:state',
			expect.objectContaining({ you: expect.objectContaining({ userId: 'misty' }) }),
		);
	});

	it('reports invalid payloads and rule violations as battle errors', async () => {
		const chooseMove = jest.fn().mockRejectedValue(
			new BadRequestException('Esse movimento não possui PP restante'),
		);
		const { gateway, client } = createGateway({ chooseMove });

		await gateway.chooseBattleMove(client, { code: 'abc', moveId: 1 });
		expect(client.emit).toHaveBeenLastCalledWith(
			'battle:error',
			expect.objectContaining({ code: 'VALIDATION_ERROR' }),
		);
		expect(chooseMove).not.toHaveBeenCalled();

		await gateway.chooseBattleMove(client, { code: '123456', moveId: 1 });
		expect(client.emit).toHaveBeenLastCalledWith('battle:error', {
			code: 'BAD_REQUEST',
			message: 'Esse movimento não possui PP restante',
		});
	});
});
