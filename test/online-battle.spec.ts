import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { LeaveRoomUseCase } from '../src/modules/rooms/application/use-cases/leave-room.use-case';
import { RematchRoomUseCase } from '../src/modules/rooms/application/use-cases/rematch-room.use-case';
import {
	OnlineBattleUseCase,
	toOnlineBattleView,
} from '../src/modules/rooms/application/use-cases/online-battle.use-case';
import { OnlineBattle } from '../src/modules/rooms/domain/entities/online-battle.entity';
import { PokemonRepository } from '../src/modules/pokemon/domain/repositories/pokemon.repository';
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
function createRoomRepository(parties: Record<string, unknown[]>, status = 'IN_PROGRESS') {
	const room = {
		id: 'room-1',
		code: '123456',
		status,
		battleData: null as unknown,
		battleVersion: 0,
		winnerId: null as string | null,
		rematchRequestedBy: [] as string[],
		members: [
			{ userId: 'ash', slot: 1, user: { id: 'ash', username: 'ash' } },
			{ userId: 'misty', slot: 2, user: { id: 'misty', username: 'misty' } },
		],
	};
	const state = { deleted: false };
	const repository = {
		room,
		state,
		findByCode: jest.fn(async (code: string) =>
			code === room.code && !state.deleted ? JSON.parse(JSON.stringify(room)) : null,
		),
		findBattleParty: jest.fn(async (userId: string) => parties[userId] ?? []),
		saveBattle: jest.fn(async (
			roomId: string,
			expectedVersion: number,
			battle: unknown,
			finish: { winnerId: string } | null,
		) => {
			if (roomId !== room.id || expectedVersion !== room.battleVersion) {
				return false;
			}
			room.battleData = battle;
			room.battleVersion += 1;
			if (finish !== null) {
				room.status = 'FINISHED';
				room.winnerId = finish.winnerId;
			}
			return true;
		}),
		requestRematch: jest.fn(async (code: string, userId: string) => {
			const refusal = rematchRefusal(code, userId);
			if (refusal) {
				return refusal;
			}
			room.rematchRequestedBy = [...new Set([...room.rematchRequestedBy, userId])];
			if (!room.members.every((member) => room.rematchRequestedBy.includes(member.userId))) {
				return { status: 'REQUESTED', room: JSON.parse(JSON.stringify(room)) };
			}
			Object.assign(room, {
				status: 'IN_PROGRESS',
				battleData: null,
				battleVersion: room.battleVersion + 1,
				winnerId: null,
				rematchRequestedBy: [],
			});
			return { status: 'STARTED', room: JSON.parse(JSON.stringify(room)) };
		}),
		cancelRematch: jest.fn(async (code: string, userId: string) => {
			const refusal = rematchRefusal(code, userId);
			if (refusal) {
				return refusal;
			}
			room.rematchRequestedBy = [];
			return { status: 'CANCELLED', room: JSON.parse(JSON.stringify(room)) };
		}),
		removeMember: jest.fn(async (roomId: string, userId: string, expectedStatus: string) => {
			if (roomId !== room.id || state.deleted) {
				return 'NOT_MEMBER';
			}
			if (room.status !== expectedStatus) {
				return 'STATUS_CHANGED';
			}
			const remaining = room.members.filter((member) => member.userId !== userId);
			if (remaining.length === room.members.length) {
				return 'NOT_MEMBER';
			}
			room.members = remaining;
			room.rematchRequestedBy = [];
			if (remaining.length === 0) {
				state.deleted = true;
				return 'ROOM_DELETED';
			}
			return 'REMOVED';
		}),
	};
	function rematchRefusal(code: string, userId: string) {
		if (code !== room.code || state.deleted || !room.members.some((member) => member.userId === userId)) {
			return { status: 'NOT_MEMBER' };
		}
		if (room.status !== 'FINISHED') {
			return { status: 'NOT_FINISHED' };
		}
		return room.members.length < 2 ? { status: 'OPPONENT_LEFT' } : null;
	}
	return repository;
}

// Species 26 is the evolution of the party species 25; `owned` lists who has it in the collection.
function createPokemonRepository(owned: Record<string, number[]> = {}) {
	const evolved = {
		...createPartyPokemon('evolved', 300, 1).pokemon,
		id: 26,
		name: 'raichu',
		types: ['electric'],
		stats: [
			{ name: 'hp', baseStat: 60 },
			{ name: 'attack', baseStat: 90 },
			{ name: 'defense', baseStat: 55 },
			{ name: 'special-attack', baseStat: 90 },
			{ name: 'special-defense', baseStat: 80 },
			{ name: 'speed', baseStat: 300 },
		],
		moves: Array.from({ length: 6 }, (_, index) => ({
			move: {
				id: index + 11,
				name: `evolved-move-${index + 1}`,
				power: 1,
				accuracy: 100,
				pp: 3,
				type: 'electric',
				damageClass: 'special',
			},
		})),
	};
	return {
		findOwnedEvolutions: jest.fn(async (userId: string, pokemonId: number) =>
			pokemonId === 25 && (owned[userId] ?? []).includes(26)
				? [{ id: 26, name: 'raichu', frontSpriteUrl: null, backSpriteUrl: null, types: [], stats: [] }]
				: [],
		),
		findBattleEncounterById: jest.fn(async (id: number) =>
			id === 26 ? evolved : id === 25 ? createPartyPokemon('base', 10, 1).pokemon : null,
		),
		findMoveCatalog: jest.fn(async () => []),
	};
}

function createUseCase(
	parties: Record<string, unknown[]>,
	status = 'IN_PROGRESS',
	ownedEvolutions: Record<string, number[]> = {},
) {
	const repository = createRoomRepository(parties, status);
	const pokemonRepository = createPokemonRepository(ownedEvolutions);
	const useCase = new OnlineBattleUseCase(
		repository as unknown as RoomRepository,
		pokemonRepository as unknown as PokemonRepository,
	);
	return {
		repository,
		pokemonRepository,
		useCase,
		leaveRoom: new LeaveRoomUseCase(repository as unknown as RoomRepository, useCase),
		rematch: new RematchRoomUseCase(repository as unknown as RoomRepository),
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
		expect(repository.saveBattle).toHaveBeenLastCalledWith('room-1', expect.any(Number), expect.any(Object), {
			winnerId: 'ash',
			loserId: 'misty',
			endReason: 'KNOCKOUT',
			turns: 2,
			winnerExperience: 50,
			loserExperience: 15,
		});
		expect(toOnlineBattleView(finished, 'ash').you.experienceGained).toBe(50);
		expect(toOnlineBattleView(finished, 'misty').you.experienceGained).toBe(15);
		expect(repository.room.status).toBe('FINISHED');
		await expect(useCase.chooseMove('123456', 'ash', 1)).rejects.toBeInstanceOf(BadRequestException);
	});

	it('gives the victory to the opponent on forfeit, even before any Pokémon is chosen', async () => {
		const { useCase, repository } = createUseCase({});

		const result = await useCase.forfeit('123456', 'misty');

		expect(result).toEqual({
			roomCode: '123456',
			memberIds: ['ash', 'misty'],
			winnerUserId: 'ash',
			forfeitedBy: 'misty',
			winnerExperience: 0,
			loserExperience: 0,
			battle: null,
		});
		expect(repository.saveBattle).toHaveBeenCalledWith('room-1', 0, null, {
			winnerId: 'ash',
			loserId: 'misty',
			endReason: 'FORFEIT',
			turns: 0,
			winnerExperience: 0,
			loserExperience: 0,
		});
		expect(repository.room.status).toBe('FINISHED');
		await expect(useCase.forfeit('123456', 'ash')).rejects.toBeInstanceOf(BadRequestException);
	});

	it('records the winner in the battle state when giving up mid-battle', async () => {
		const { useCase } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1)],
			misty: [createPartyPokemon('misty-1', 10, 1)],
		});
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		await useCase.selectPokemon('123456', 'misty', 'misty-1');
		await useCase.chooseMove('123456', 'misty', 1);

		const result = await useCase.forfeit('123456', 'ash');

		expect(result.winnerUserId).toBe('misty');
		expect(result.battle?.winnerUserId).toBe('misty');
		expect(result.battle?.players[1].pendingMoveId).toBeNull();
	});

	it('gives XP to the winner only after a turn was played when the loser gives up', async () => {
		const { useCase, repository } = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1)],
			misty: [createPartyPokemon('misty-1', 10, 1)],
		});
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		await useCase.selectPokemon('123456', 'misty', 'misty-1');
		await useCase.chooseMove('123456', 'ash', 1);
		await useCase.chooseMove('123456', 'misty', 1);

		const result = await useCase.forfeit('123456', 'misty');

		expect(result).toMatchObject({ winnerExperience: 50, loserExperience: 0 });
		expect(repository.saveBattle).toHaveBeenLastCalledWith('room-1', expect.any(Number), expect.any(Object),
			expect.objectContaining({ endReason: 'FORFEIT', turns: 1 }));
		expect(result.battle?.experienceAwarded).toEqual({ ash: 50, misty: 0 });
	});

	it('cannot give up a room still waiting for the second player', async () => {
		const { useCase } = createUseCase({}, 'WAITING');

		await expect(useCase.forfeit('123456', 'ash')).rejects.toBeInstanceOf(BadRequestException);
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

	it('evolves the active Pokémon without using the turn and restores its HP', async () => {
		const { useCase, pokemonRepository } = createUseCase({
			ash: [createPartyPokemon('ash-1', 10, 1)],
			misty: [createPartyPokemon('misty-1', 200, 5)],
		}, 'IN_PROGRESS', { ash: [26] });
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		await useCase.selectPokemon('123456', 'misty', 'misty-1');
		await useCase.chooseMove('123456', 'ash', 1);
		const hurt = await useCase.chooseMove('123456', 'misty', 1);
		expect(hurt.battle.players[0].team[0].currentHp).toBeLessThan(11);
		expect(toOnlineBattleView(hurt, 'ash').you.canEvolve).toBe(true);
		expect(toOnlineBattleView(hurt, 'ash').you.active?.evolutionOptions)
			.toEqual([{ pokemonId: 26, name: 'raichu' }]);

		const evolved = await useCase.evolve('123456', 'ash', 26);
		const active = evolved.battle.players[0].team[0];
		expect(evolved.battle.turn).toBe(2);
		expect(active).toMatchObject({
			pokemonId: 26,
			basePokemonId: 25,
			name: 'raichu',
			level: 1,
			maxHp: 12,
			currentHp: 12,
			evolutionOptions: [],
		});
		expect(Object.keys(active.movePp)).toEqual(['11', '12', '13', '14', '15', '16']);
		expect(evolved.battle.lastEvolution).toEqual({
			turn: 2,
			userId: 'ash',
			userPokemonId: 'ash-1',
			fromPokemonId: 25,
			toPokemonId: 26,
		});
		const mistyView = toOnlineBattleView(evolved, 'misty');
		expect(mistyView.opponent.active).toMatchObject({ pokemonId: 26, basePokemonId: 25 });
		expect(mistyView.lastEvolution?.toPokemonId).toBe(26);
		expect(toOnlineBattleView(evolved, 'ash').you.canEvolve).toBe(false);
		expect(pokemonRepository.findOwnedEvolutions).toHaveBeenCalledWith('ash', 25);

		// The evolved form fights with its own moves and is faster now.
		await useCase.chooseMove('123456', 'ash', 11);
		const turn = await useCase.chooseMove('123456', 'misty', 1);
		expect(turn.battle.lastTurn?.firstUserId).toBe('ash');
		expect(turn.battle.players[0].team[0].movePp['11']).toBe(2);
	});

	it('only evolves into a species the trainer owns, before the move and once per turn', async () => {
		const { useCase } = createUseCase({
			ash: [createPartyPokemon('ash-1', 10, 1)],
			misty: [createPartyPokemon('misty-1', 200, 1)],
		}, 'IN_PROGRESS', { ash: [26] });
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		await useCase.selectPokemon('123456', 'misty', 'misty-1');

		await expect(useCase.evolve('123456', 'misty', 26)).rejects.toThrow(
			'Esse Pokémon não pode evoluir para a espécie escolhida; tenha a evolução na coleção',
		);
		await useCase.chooseMove('123456', 'ash', 1);
		await expect(useCase.evolve('123456', 'ash', 26)).rejects.toThrow(
			'Evolua antes de escolher o movimento do turno',
		);
	});

	it('does not let an evolved Pokémon evolve again in the same turn', async () => {
		const { useCase, pokemonRepository } = createUseCase({
			ash: [createPartyPokemon('ash-1', 10, 1)],
			misty: [createPartyPokemon('misty-1', 200, 1)],
		}, 'IN_PROGRESS', { ash: [26] });
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		await useCase.selectPokemon('123456', 'misty', 'misty-1');
		await useCase.evolve('123456', 'ash', 26);
		pokemonRepository.findOwnedEvolutions.mockResolvedValue([
			{ id: 26, name: 'raichu', frontSpriteUrl: null, backSpriteUrl: null, types: [], stats: [] },
		]);

		await expect(useCase.evolve('123456', 'ash', 26)).rejects.toThrow(
			'O Pokémon só pode evoluir um estágio por turno',
		);
	});

	it('applies status moves, reports the turn events and shows the type matchup', async () => {
		const pikachu = createPartyPokemon('ash-1', 200, 1);
		pikachu.pokemon.moves[0].move = {
			id: 86,
			name: 'thunder-wave',
			power: null as unknown as number,
			accuracy: 100,
			pp: 20,
			type: 'electric',
			damageClass: 'status',
		};
		const staryu = createPartyPokemon('misty-1', 10, 1);
		staryu.pokemon.types = ['water'];
		const { useCase } = createUseCase({ ash: [pikachu], misty: [staryu] });
		await useCase.selectPokemon('123456', 'ash', 'ash-1');
		const ready = await useCase.selectPokemon('123456', 'misty', 'misty-1');
		const ashView = toOnlineBattleView(ready, 'ash');
		expect(ashView.you.matchup).toBe('ADVANTAGE');
		expect(toOnlineBattleView(ready, 'misty').you.matchup).toBe('DISADVANTAGE');
		expect(ashView.you.active?.moves.find(({ id }) => id === 86)?.effectiveness).toBeNull();
		expect(ashView.you.active?.moves.find(({ id }) => id === 2)?.effectiveness).toBe(1);

		await useCase.chooseMove('123456', 'ash', 86);
		const turn = await useCase.chooseMove('123456', 'misty', 1);

		const mistyView = toOnlineBattleView(turn, 'misty');
		const paralyzed = mistyView.you.active?.status;
		expect(paralyzed).toBe('PARALYSIS');
		expect(toOnlineBattleView(turn, 'ash').opponent.active?.status).toBe('PARALYSIS');
		expect(turn.battle.lastTurn?.events).toContainEqual({ type: 'STATUS', userId: 'misty', status: 'PARALYSIS' });
		expect(turn.battle.lastTurn?.events?.[0]).toMatchObject({ type: 'MOVE', userId: 'ash', moveName: 'thunder-wave' });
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

describe('leaving online rooms', () => {
	it('closes a waiting room when its host leaves', async () => {
		const { leaveRoom, repository } = createUseCase({}, 'WAITING');
		repository.room.members = [repository.room.members[0]];

		const result = await leaveRoom.execute('123456', 'ash');

		expect(result).toMatchObject({ roomDeleted: true, forfeit: null, remainingMembers: [] });
		expect(repository.removeMember).toHaveBeenCalledWith('room-1', 'ash', 'WAITING');
		expect(repository.saveBattle).not.toHaveBeenCalled();
	});

	it('counts leaving a match in progress as giving up', async () => {
		const { leaveRoom, repository } = createUseCase({});

		const result = await leaveRoom.execute('123456', 'misty');

		expect(result.forfeit).toMatchObject({ winnerUserId: 'ash', forfeitedBy: 'misty' });
		expect(result).toMatchObject({
			status: 'FINISHED',
			roomDeleted: false,
			remainingMembers: [{ id: 'ash', username: 'ash', slot: 1 }],
		});
		expect(repository.removeMember).toHaveBeenCalledWith('room-1', 'misty', 'FINISHED');
		expect(repository.room.winnerId).toBe('ash');
	});

	it('deletes a finished room when its last member leaves', async () => {
		const { leaveRoom, repository } = createUseCase({}, 'FINISHED');

		await expect(leaveRoom.execute('123456', 'ash')).resolves.toMatchObject({ forfeit: null, roomDeleted: false });
		await expect(leaveRoom.execute('123456', 'misty')).resolves.toMatchObject({ roomDeleted: true });
		expect(repository.saveBattle).not.toHaveBeenCalled();
	});

	it('gives up instead when the second player joined while the host was leaving', async () => {
		const { leaveRoom, repository } = createUseCase({});
		repository.findByCode.mockResolvedValueOnce({
			...JSON.parse(JSON.stringify(repository.room)),
			status: 'WAITING',
		});

		const result = await leaveRoom.execute('123456', 'ash');

		expect(repository.removeMember).toHaveBeenNthCalledWith(1, 'room-1', 'ash', 'WAITING');
		expect(repository.removeMember).toHaveBeenNthCalledWith(2, 'room-1', 'ash', 'FINISHED');
		expect(result.forfeit?.winnerUserId).toBe('misty');
	});

	it('does not let a user leave a room they are not in', async () => {
		const { leaveRoom } = createUseCase({});

		await expect(leaveRoom.execute('123456', 'brock')).rejects.toBeInstanceOf(NotFoundException);
	});
});

describe('rematches', () => {
	async function finishByKnockout() {
		const setup = createUseCase({
			ash: [createPartyPokemon('ash-1', 200, 1000)],
			misty: [createPartyPokemon('misty-1', 10, 1)],
		});
		await setup.useCase.selectPokemon('123456', 'ash', 'ash-1');
		await setup.useCase.selectPokemon('123456', 'misty', 'misty-1');
		await setup.useCase.chooseMove('123456', 'ash', 1);
		const finished = await setup.useCase.chooseMove('123456', 'misty', 1);
		return { ...setup, finished };
	}

	it('reports the knockout that finished the match', async () => {
		const { finished, repository } = await finishByKnockout();

		expect(finished.finish).toMatchObject({
			winnerId: 'ash',
			loserId: 'misty',
			endReason: 'KNOCKOUT',
			winnerExperience: 50,
			loserExperience: 15,
		});
		expect(repository.room.status).toBe('FINISHED');
	});

	it('starts a fresh match in the same room once both players ask for it', async () => {
		const { useCase, rematch, repository } = await finishByKnockout();
		const finishedVersion = repository.room.battleVersion;

		const requested = await rematch.request('123456', 'misty');
		expect(requested).toMatchObject({
			outcome: 'REQUESTED',
			status: 'FINISHED',
			rematchRequestedBy: ['misty'],
		});
		await expect(rematch.request('123456', 'misty')).resolves.toMatchObject({ rematchRequestedBy: ['misty'] });

		const started = await rematch.request('123456', 'ash');
		expect(started).toMatchObject({ outcome: 'STARTED', status: 'IN_PROGRESS', rematchRequestedBy: [] });
		expect(repository.room).toMatchObject({ battleData: null, winnerId: null });
		expect(repository.room.battleVersion).toBe(finishedVersion + 1);

		// The first selection snapshots the parties again, at full HP, from turn 1.
		const fresh = await useCase.selectPokemon('123456', 'misty', 'misty-1');
		expect(fresh.battle).toMatchObject({ turn: 1, winnerUserId: null, lastTurn: null });
		expect(fresh.battle.players[1].team[0]).toMatchObject({ currentHp: 11, maxHp: 11 });
		expect(fresh.finish).toBeNull();
	});

	it('clears the requests when a player cancels or declines', async () => {
		const { rematch } = await finishByKnockout();
		await rematch.request('123456', 'ash');

		await expect(rematch.cancel('123456', 'misty')).resolves.toMatchObject({
			outcome: 'CANCELLED',
			rematchRequestedBy: [],
		});
		await expect(rematch.request('123456', 'misty')).resolves.toMatchObject({ outcome: 'REQUESTED' });
	});

	it('only offers a rematch after the match ended and while both players are in the room', async () => {
		const ongoing = createUseCase({ ash: [], misty: [] });
		await expect(ongoing.rematch.request('123456', 'ash')).rejects.toThrow(
			'A revanche só pode ser combinada depois que a partida termina',
		);
		await expect(ongoing.rematch.request('123456', 'brock')).rejects.toBeInstanceOf(NotFoundException);

		const { rematch, leaveRoom } = await finishByKnockout();
		await rematch.request('123456', 'ash');
		await leaveRoom.execute('123456', 'misty');
		await expect(rematch.request('123456', 'ash')).rejects.toThrow(
			'O oponente saiu da sala; crie uma nova sala para jogar de novo',
		);
	});
});

describe('online battle gateway events', () => {
	function createGateway(
		useCase: Partial<Record<keyof OnlineBattleUseCase, jest.Mock>>,
		leaveRoom: Partial<Record<keyof LeaveRoomUseCase, jest.Mock>> = {},
		rematch: Partial<Record<keyof RematchRoomUseCase, jest.Mock>> = {},
	) {
		const gateway = new RoomsGateway(
			{} as RoomRepository,
			{} as JwtService,
			useCase as unknown as OnlineBattleUseCase,
			leaveRoom as unknown as LeaveRoomUseCase,
			rematch as unknown as RematchRoomUseCase,
		);
		const channels: Record<string, jest.Mock> = {};
		const socketsLeave = jest.fn();
		gateway.server = {
			to: jest.fn((channel: string) => {
				channels[channel] ??= jest.fn();
				return { emit: channels[channel] };
			}),
			in: jest.fn(() => ({ socketsLeave })),
		} as unknown as RoomsGateway['server'];
		const client = {
			data: { userId: 'ash', roomCode: '123456' },
			emit: jest.fn(),
		} as unknown as Socket;
		return { gateway, channels, client, socketsLeave };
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

	it('announces a forfeit to both members and sends the final battle view', async () => {
		const finished = { ...battle, winnerUserId: 'misty' };
		const forfeit = jest.fn().mockResolvedValue({
			roomCode: '123456',
			memberIds: ['ash', 'misty'],
			winnerUserId: 'misty',
			forfeitedBy: 'ash',
			winnerExperience: 50,
			loserExperience: 0,
			battle: finished,
		});
		const { gateway, channels, client } = createGateway({ forfeit });

		await gateway.forfeitRoom(client, { code: '123456' });

		const forfeited = {
			code: '123456',
			status: 'FINISHED',
			winnerUserId: 'misty',
			forfeitedBy: 'ash',
			winnerExperience: 50,
			loserExperience: 0,
		};
		expect(channels['user:ash']).toHaveBeenCalledWith('room:forfeited', expect.objectContaining(forfeited));
		expect(channels['user:misty']).toHaveBeenCalledWith('room:forfeited', expect.objectContaining(forfeited));
		expect(channels['user:misty']).toHaveBeenCalledWith(
			'battle:state',
			expect.objectContaining({ status: 'FINISHED', winnerUserId: 'misty' }),
		);
	});

	it('tells both members the room finished when a move knocks out the last Pokémon', async () => {
		const chooseMove = jest.fn().mockResolvedValue({
			roomCode: '123456',
			memberIds: ['ash', 'misty'],
			battle: { ...battle, winnerUserId: 'ash' },
			finish: {
				winnerId: 'ash',
				loserId: 'misty',
				endReason: 'KNOCKOUT',
				turns: 3,
				winnerExperience: 50,
				loserExperience: 15,
			},
		});
		const { gateway, channels, client } = createGateway({ chooseMove });

		await gateway.chooseBattleMove(client, { code: '123456', moveId: 1 });

		const finished = {
			code: '123456',
			status: 'FINISHED',
			winnerUserId: 'ash',
			endReason: 'KNOCKOUT',
			winnerExperience: 50,
			loserExperience: 15,
		};
		expect(channels['user:ash']).toHaveBeenCalledWith('room:finished', expect.objectContaining(finished));
		expect(channels['user:misty']).toHaveBeenCalledWith('room:finished', expect.objectContaining(finished));
	});

	it('does not announce a finish for moves that keep the match going', async () => {
		const chooseMove = jest.fn().mockResolvedValue({
			roomCode: '123456',
			memberIds: ['ash', 'misty'],
			battle,
			finish: null,
		});
		const { gateway, channels, client } = createGateway({ chooseMove });

		await gateway.chooseBattleMove(client, { code: '123456', moveId: 1 });

		expect(channels['user:misty']).not.toHaveBeenCalledWith('room:finished', expect.anything());
	});

	it('announces rematch requests, cancellations and the new match to both members', async () => {
		const room = {
			roomId: 'room-1',
			roomCode: '123456',
			members: [
				{ id: 'ash', username: 'ash', slot: 1 },
				{ id: 'misty', username: 'misty', slot: 2 },
			],
		};
		const request = jest.fn()
			.mockResolvedValueOnce({ ...room, status: 'FINISHED', rematchRequestedBy: ['ash'], outcome: 'REQUESTED' })
			.mockResolvedValueOnce({ ...room, status: 'IN_PROGRESS', rematchRequestedBy: [], outcome: 'STARTED' });
		const cancel = jest.fn().mockResolvedValue({
			...room,
			status: 'FINISHED',
			rematchRequestedBy: [],
			outcome: 'CANCELLED',
		});
		const { gateway, channels, client } = createGateway({}, {}, { request, cancel });

		await gateway.requestRematch(client, { code: '123456' });
		expect(request).toHaveBeenCalledWith('123456', 'ash');
		expect(channels['user:misty']).toHaveBeenCalledWith(
			'room:rematch-requested',
			expect.objectContaining({ code: '123456', rematchRequestedBy: ['ash'] }),
		);

		await gateway.cancelRematch(client, { code: '123456' });
		expect(channels['user:misty']).toHaveBeenCalledWith(
			'room:rematch-cancelled',
			expect.objectContaining({ code: '123456', rematchRequestedBy: [], cancelledBy: 'ash' }),
		);

		await gateway.requestRematch(client, { code: '123456' });
		for (const member of ['user:ash', 'user:misty']) {
			expect(channels[member]).toHaveBeenCalledWith(
				'room:rematch-started',
				expect.objectContaining({
					roomId: 'room-1',
					code: '123456',
					status: 'IN_PROGRESS',
					members: room.members,
					rematchRequestedBy: [],
				}),
			);
		}
	});

	it('reports a refused rematch to the sender only', async () => {
		const request = jest.fn().mockRejectedValue(
			new BadRequestException('A revanche só pode ser combinada depois que a partida termina'),
		);
		const { gateway, channels, client } = createGateway({}, {}, { request });

		await gateway.requestRematch(client, { code: '123456' });

		expect(client.emit).toHaveBeenCalledWith('room:error', {
			code: 'BAD_REQUEST',
			message: 'A revanche só pode ser combinada depois que a partida termina',
		});
		expect(channels['user:misty']).toBeUndefined();
	});

	it('removes the leaver from the room channel and informs who stays', async () => {
		const execute = jest.fn().mockResolvedValue({
			roomId: 'room-1',
			roomCode: '123456',
			status: 'FINISHED',
			roomDeleted: false,
			remainingMembers: [{ id: 'misty', username: 'misty', slot: 2 }],
			forfeit: {
				roomCode: '123456',
				memberIds: ['ash', 'misty'],
				winnerUserId: 'misty',
				forfeitedBy: 'ash',
				winnerExperience: 0,
				loserExperience: 0,
				battle: null,
			},
		});
		const { gateway, channels, client, socketsLeave } = createGateway({}, { execute });

		await gateway.leaveRoom(client, { code: '123456' });

		expect(execute).toHaveBeenCalledWith('123456', 'ash');
		expect(socketsLeave).toHaveBeenCalledWith('room:123456');
		expect(client.data.roomCode).toBeUndefined();
		expect(channels['user:ash']).toHaveBeenCalledWith('room:left', expect.objectContaining({ code: '123456' }));
		expect(channels['user:misty']).toHaveBeenCalledWith(
			'room:forfeited',
			expect.objectContaining({ winnerUserId: 'misty' }),
		);
		expect(channels['user:misty']).toHaveBeenCalledWith(
			'room:player-left',
			expect.objectContaining({
				status: 'FINISHED',
				members: [{ id: 'misty', username: 'misty', slot: 2 }],
			}),
		);
		expect(channels['user:misty']).not.toHaveBeenCalledWith('battle:state', expect.anything());
	});

	it('reports room event failures on room:error', async () => {
		const execute = jest.fn().mockRejectedValue(new NotFoundException('Sala não encontrada'));
		const { gateway, client } = createGateway({}, { execute });

		await gateway.leaveRoom(client, { code: '123456' });

		expect(client.emit).toHaveBeenCalledWith('room:error', {
			code: 'NOT_FOUND',
			message: 'Sala não encontrada',
		});
	});
});
