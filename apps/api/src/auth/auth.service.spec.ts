import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { User } from '../users/user.entity.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService, RefreshFailedException } from './auth.service.js';
import type { PasswordService } from './password.service.js';
import type { RotationResult, TokenService } from './token.service.js';

function makeUser(): User {
  return Object.assign(new User(), {
    id: 'user-1',
    email: 'ann@example.com',
    name: 'Ann',
    passwordHash: 'stored-hash',
    avatarUrl: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  });
}

function setup() {
  const users = {
    create: vi.fn(async () => makeUser()),
    findByEmail: vi.fn(async (): Promise<User | null> => makeUser()),
    findById: vi.fn(async (): Promise<User | null> => makeUser()),
  };
  const passwords = {
    hash: vi.fn(async () => 'new-hash'),
    verify: vi.fn(async () => true),
    verifyDummy: vi.fn(async () => false as const),
  };
  const expiresAt = new Date('2027-01-01T00:00:00Z');
  const tokens = {
    issue: vi.fn(async () => ({ id: 'rt-1', token: 'refresh-1', expiresAt })),
    signAccessToken: vi.fn(async () => 'access-1'),
    rotate: vi.fn(async (): Promise<RotationResult> => ({
      kind: 'rotated',
      userId: 'user-1',
      familyId: 'family-1',
      refresh: { token: 'refresh-2', expiresAt },
    })),
    revokeSession: vi.fn(async () => undefined),
  };
  const service = new AuthService(
    users as unknown as UsersService,
    passwords as unknown as PasswordService,
    tokens as unknown as TokenService,
  );
  return { service, users, passwords, tokens };
}

describe('AuthService', () => {
  describe('register', () => {
    it('hashes the password and starts a session', async () => {
      const { service, users, tokens } = setup();
      const session = await service.register({
        email: 'ann@example.com',
        password: 'password123',
        name: 'Ann',
      });
      expect(users.create).toHaveBeenCalledWith({
        email: 'ann@example.com',
        name: 'Ann',
        passwordHash: 'new-hash',
      });
      expect(session.body.accessToken).toBe('access-1');
      expect(session.body.user).not.toHaveProperty('passwordHash');
      expect(session.refresh.token).toBe('refresh-1');
      // Access token and refresh token belong to the same new session.
      const familyId = (tokens.issue.mock.calls[0] as unknown[] | undefined)?.[1];
      expect(tokens.signAccessToken).toHaveBeenCalledWith('user-1', familyId);
    });

    it('propagates 409 for a duplicate email', async () => {
      const { service, users } = setup();
      users.create.mockRejectedValueOnce(new ConflictException());
      await expect(
        service.register({ email: 'ann@example.com', password: 'password123', name: 'Ann' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('validateCredentials', () => {
    it('returns the user for a correct password', async () => {
      const { service } = setup();
      await expect(service.validateCredentials('ann@example.com', 'pw')).resolves.toMatchObject({
        id: 'user-1',
      });
    });

    it('returns null for a wrong password', async () => {
      const { service, passwords } = setup();
      passwords.verify.mockResolvedValueOnce(false);
      await expect(service.validateCredentials('ann@example.com', 'bad')).resolves.toBeNull();
    });

    it('still runs a password check for an unknown email', async () => {
      const { service, users, passwords } = setup();
      users.findByEmail.mockResolvedValueOnce(null);
      await expect(service.validateCredentials('nobody@example.com', 'pw')).resolves.toBeNull();
      expect(passwords.verifyDummy).toHaveBeenCalledWith('pw');
    });
  });

  describe('refresh', () => {
    it('returns a new access token and the rotated refresh token', async () => {
      const { service, tokens } = setup();
      const session = await service.refresh('refresh-1');
      expect(tokens.rotate).toHaveBeenCalledWith('refresh-1');
      expect(tokens.signAccessToken).toHaveBeenCalledWith('user-1', 'family-1');
      expect(session.refresh.token).toBe('refresh-2');
    });

    it('rejects a missing cookie without touching the database', async () => {
      const { service, tokens } = setup();
      await expect(service.refresh(undefined)).rejects.toMatchObject({ code: 'refresh_invalid' });
      expect(tokens.rotate).not.toHaveBeenCalled();
    });

    it.each([
      ['race', 'refresh_race'],
      ['reuse', 'refresh_invalid'],
      ['invalid', 'refresh_invalid'],
    ] as const)('maps rotation result %s to code %s', async (kind, code) => {
      const { service, tokens } = setup();
      tokens.rotate.mockResolvedValueOnce({ kind });
      const error = await service.refresh('t').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RefreshFailedException);
      expect(error).toMatchObject({ code });
      expect(tokens.signAccessToken).not.toHaveBeenCalled();
    });

    it('rejects when the user no longer exists', async () => {
      const { service, users } = setup();
      users.findById.mockResolvedValueOnce(null);
      await expect(service.refresh('t')).rejects.toBeInstanceOf(RefreshFailedException);
    });
  });

  describe('logout', () => {
    it('revokes the session of the cookie', async () => {
      const { service, tokens } = setup();
      await service.logout('refresh-1');
      expect(tokens.revokeSession).toHaveBeenCalledWith('refresh-1');
    });

    it('does nothing without a cookie', async () => {
      const { service, tokens } = setup();
      await service.logout(undefined);
      expect(tokens.revokeSession).not.toHaveBeenCalled();
    });
  });

  describe('me', () => {
    it('returns 401 when the user is gone', async () => {
      const { service, users } = setup();
      users.findById.mockResolvedValueOnce(null);
      await expect(service.me('user-1')).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
