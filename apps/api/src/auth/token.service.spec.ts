import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { DataSource } from 'typeorm';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { decideRotation, TokenService } from './token.service.js';

const now = new Date('2026-12-24T12:00:00Z');
const later = new Date(now.getTime() + 60_000);
const secondsAgo = (s: number) => new Date(now.getTime() - s * 1000);

describe('decideRotation', () => {
  it('rotates a live token', () => {
    expect(
      decideRotation(
        { expiresAt: later, revokedAt: null, revokedReason: null, raceSeenAt: null },
        now,
      ),
    ).toBe('rotate');
  });

  it('rejects an unknown token', () => {
    expect(decideRotation(null, now)).toBe('invalid');
  });

  it('rejects an expired token', () => {
    expect(
      decideRotation(
        { expiresAt: now, revokedAt: null, revokedReason: null, raceSeenAt: null },
        now,
      ),
    ).toBe('invalid');
  });

  it('treats a token rotated inside the grace window as a race', () => {
    const row = {
      expiresAt: later,
      revokedAt: secondsAgo(3),
      revokedReason: 'rotated' as const,
      raceSeenAt: null,
    };
    expect(decideRotation(row, now)).toBe('race');
  });

  it('treats a token rotated outside the grace window as reuse', () => {
    const row = {
      expiresAt: later,
      revokedAt: secondsAgo(11),
      revokedReason: 'rotated' as const,
      raceSeenAt: null,
    };
    expect(decideRotation(row, now)).toBe('reuse');
  });

  it('treats a second race presentation of the same token as reuse', () => {
    const row = {
      expiresAt: later,
      revokedAt: secondsAgo(3),
      revokedReason: 'rotated' as const,
      raceSeenAt: secondsAgo(1),
    };
    expect(decideRotation(row, now)).toBe('reuse');
  });

  it('still detects reuse of an old rotated token after it expired', () => {
    const row = {
      expiresAt: secondsAgo(1),
      revokedAt: secondsAgo(3600),
      revokedReason: 'rotated' as const,
      raceSeenAt: null,
    };
    expect(decideRotation(row, now)).toBe('reuse');
  });

  it('rejects logged-out and reuse-revoked tokens without a new reuse event', () => {
    expect(
      decideRotation(
        { expiresAt: later, revokedAt: secondsAgo(60), revokedReason: 'logout', raceSeenAt: null },
        now,
      ),
    ).toBe('invalid');
    expect(
      decideRotation(
        { expiresAt: later, revokedAt: secondsAgo(60), revokedReason: 'reuse', raceSeenAt: null },
        now,
      ),
    ).toBe('invalid');
  });
});

describe('TokenService.hashToken', () => {
  const make = (secret: string) =>
    new TokenService(
      {} as DataSource,
      {} as JwtService,
      {
        get: (key: string) => (key === 'JWT_REFRESH_SECRET' ? secret : '7d'),
      } as unknown as ConfigService<EnvironmentVariables, true>,
    );

  it('is a deterministic 64-char hex HMAC keyed by the refresh secret', () => {
    const a = make('a'.repeat(32));
    expect(a.hashToken('token')).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hashToken('token')).toBe(a.hashToken('token'));
    expect(make('b'.repeat(32)).hashToken('token')).not.toBe(a.hashToken('token'));
  });
});
