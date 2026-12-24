import { createHmac, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { parseDurationSeconds } from '../config/duration.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { REFRESH_REUSE_GRACE_MS, type AccessTokenPayload } from './auth.constants.js';
import { RefreshToken, type RevokedReason } from './refresh-token.entity.js';

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export type RotationDecision = 'rotate' | 'race' | 'reuse' | 'invalid';

export type RotationResult =
  | { kind: 'rotated'; userId: string; familyId: string; refresh: IssuedRefreshToken }
  | { kind: 'race' | 'reuse' | 'invalid' };

type TokenState = Pick<RefreshToken, 'expiresAt' | 'revokedAt' | 'revokedReason' | 'raceSeenAt'>;

/** Pure decision for a presented refresh token; the caller holds a row lock on it. */
export function decideRotation(
  row: TokenState | null,
  now: Date,
  graceMs = REFRESH_REUSE_GRACE_MS,
): RotationDecision {
  if (!row) return 'invalid';
  if (row.revokedAt) {
    // Logged-out or already-killed sessions are simply invalid.
    if (row.revokedReason !== 'rotated') return 'invalid';
    if (now.getTime() - row.revokedAt.getTime() >= graceMs) return 'reuse';
    // A real multi-tab race presents the old token once; the client then retries with the
    // new cookie. Presenting it again means someone else holds the newer token.
    return row.raceSeenAt ? 'reuse' : 'race';
  }
  if (row.expiresAt.getTime() <= now.getTime()) return 'invalid';
  return 'rotate';
}

@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);
  private readonly refreshSecret: string;
  private readonly refreshTtlMs: number;

  constructor(
    private readonly dataSource: DataSource,
    private readonly jwt: JwtService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.refreshSecret = config.get('JWT_REFRESH_SECRET', { infer: true });
    this.refreshTtlMs = parseDurationSeconds(config.get('JWT_REFRESH_TTL', { infer: true })) * 1000;
  }

  /** Keyed hash: a leaked database alone cannot be matched against stolen cookies. */
  hashToken(token: string): string {
    return createHmac('sha256', this.refreshSecret).update(token).digest('hex');
  }

  signAccessToken(userId: string, sessionId: string): Promise<string> {
    const payload: AccessTokenPayload = { sub: userId, sid: sessionId };
    return this.jwt.signAsync(payload);
  }

  async issue(
    userId: string,
    familyId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<IssuedRefreshToken & { id: string }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.refreshTtlMs);
    const repo = manager.getRepository(RefreshToken);
    const row = await repo.save(
      repo.create({
        userId,
        familyId,
        tokenHash: this.hashToken(token),
        expiresAt,
        revokedAt: null,
        revokedReason: null,
        replacedById: null,
      }),
    );
    return { id: row.id, token, expiresAt };
  }

  /**
   * Rotates a refresh token inside one transaction. Every path that changes a family
   * (rotate, reuse, logout) first takes a per-family advisory lock, so a revocation can
   * never miss a token that a concurrent rotation is about to commit.
   * Every branch returns (never throws) so a reuse revocation is committed.
   */
  async rotate(token: string): Promise<RotationResult> {
    const probe = await this.findByToken(token);
    if (!probe) return { kind: 'invalid' };

    return this.dataSource.transaction(async (manager): Promise<RotationResult> => {
      await this.lockFamily(manager, probe.familyId);
      const repo = manager.getRepository(RefreshToken);
      const row = await repo
        .createQueryBuilder('t')
        .setLock('pessimistic_write')
        .where('t.id = :id', { id: probe.id })
        .getOne();
      const now = new Date();
      const decision = decideRotation(row, now);

      if (decision === 'invalid') return { kind: 'invalid' };
      if (!row) return { kind: 'invalid' }; // unreachable: decideRotation(null) is 'invalid'

      if (decision === 'race') {
        await repo.update({ id: row.id }, { raceSeenAt: now });
        return { kind: 'race' };
      }

      if (decision === 'reuse') {
        await this.revokeFamily(manager, row.familyId, 'reuse', now);
        this.logger.warn(`Refresh token reuse detected: user=${row.userId} family=${row.familyId}`);
        return { kind: 'reuse' };
      }

      const next = await this.issue(row.userId, row.familyId, manager);
      await repo.update(
        { id: row.id },
        { revokedAt: now, revokedReason: 'rotated', replacedById: next.id },
      );
      return {
        kind: 'rotated',
        userId: row.userId,
        familyId: row.familyId,
        refresh: { token: next.token, expiresAt: next.expiresAt },
      };
    });
  }

  /** Logout: ends the whole session the token belongs to. Unknown tokens are ignored. */
  async revokeSession(token: string): Promise<void> {
    const probe = await this.findByToken(token);
    if (!probe) return;
    await this.dataSource.transaction(async (manager) => {
      await this.lockFamily(manager, probe.familyId);
      await this.revokeFamily(manager, probe.familyId, 'logout', new Date());
    });
  }

  /** Unlocked lookup, only to learn the family id before taking the family lock. */
  private findByToken(token: string): Promise<Pick<RefreshToken, 'id' | 'familyId'> | null> {
    return this.dataSource.getRepository(RefreshToken).findOne({
      where: { tokenHash: this.hashToken(token) },
      select: { id: true, familyId: true },
    });
  }

  /** Lock order everywhere: family lock first, then row locks (no deadlocks). */
  private async lockFamily(manager: EntityManager, familyId: string): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [familyId]);
  }

  private async revokeFamily(
    manager: EntityManager,
    familyId: string,
    reason: RevokedReason,
    now: Date,
  ): Promise<void> {
    await manager
      .getRepository(RefreshToken)
      .update({ familyId, revokedAt: IsNull() }, { revokedAt: now, revokedReason: reason });
  }
}
