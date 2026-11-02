describe('api response contracts', () => {
  it('should expose auth responses through dto contracts without passwordHash', () => {
    const { AuthResponseDto, AuthUserDto } = require('../src/modules/auth/presentation/dto/auth-response.dto');
    const { UserProfileDto } = require('../src/modules/users/presentation/dto/user-profile.dto');
    const { RoomJoinedDto, RoomErrorDto } = require('../src/modules/rooms/presentation/dto/room-events.dto');

    const authUser = Object.assign(new AuthUserDto(), {
      id: 'user-1',
      username: 'ash',
      email: 'ash@example.com',
      createdAt: new Date('2024-01-01T00:00:00.000Z'),
      updatedAt: new Date('2024-01-02T00:00:00.000Z'),
    });

    const response = Object.assign(new AuthResponseDto(), {
      accessToken: 'jwt-token',
      user: authUser,
    });

    expect(response.accessToken).toBe('jwt-token');
    expect(response.user).toEqual(expect.objectContaining({
      id: 'user-1',
      username: 'ash',
      email: 'ash@example.com',
    }));
    expect(Object.keys(response.user)).not.toContain('passwordHash');
    expect(Object.keys(response.user)).not.toContain('level');
    expect(Object.keys(response.user)).not.toContain('experience');

    const profile = Object.assign(new UserProfileDto(), {
      id: 'user-1',
      username: 'ash',
      email: 'ash@example.com',
      experience: 250,
      level: 3,
      experienceToNextLevel: 50,
      coins: 120,
      createdAt: new Date('2024-01-01T00:00:00.000Z'),
      updatedAt: new Date('2024-01-02T00:00:00.000Z'),
    });

    expect(profile).toEqual(expect.objectContaining({
      id: 'user-1',
      username: 'ash',
      email: 'ash@example.com',
      experience: 250,
      level: 3,
      experienceToNextLevel: 50,
      coins: 120,
    }));
    expect(Object.keys(profile)).not.toContain('passwordHash');

    const roomJoined = Object.assign(new RoomJoinedDto(), {
      roomId: 'room-123',
      code: '123456',
      status: 'WAITING',
    });
    const roomError = Object.assign(new RoomErrorDto(), {
      code: 'ROOM_NOT_FOUND',
      message: 'Sala não encontrada',
    });

    expect(roomJoined).toEqual(expect.objectContaining({
      roomId: 'room-123',
      code: '123456',
      status: 'WAITING',
    }));
    expect(roomError).toEqual(expect.objectContaining({
      code: 'ROOM_NOT_FOUND',
      message: 'Sala não encontrada',
    }));
  });
});
