import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { User } from '../users/user.entity.js';

export const REVOKED_REASONS = ['rotated', 'logout', 'reuse'] as const;
export type RevokedReason = (typeof REVOKED_REASONS)[number];

@Entity({ name: 'refresh_tokens' })
@Check('chk_refresh_tokens_revoked_reason', `"revoked_reason" IN ('rotated', 'logout', 'reuse')`)
@Check(
  'chk_refresh_tokens_revoked_consistent',
  `("revoked_at" IS NULL) = ("revoked_reason" IS NULL)`,
)
export class RefreshToken {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'pk_refresh_tokens' })
  id!: string;

  @Index('idx_refresh_tokens_user')
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'fk_refresh_tokens_user' })
  user!: Relation<User>;

  /** Session id: every token produced by rotating one login shares it. */
  @Index('idx_refresh_tokens_family')
  @Column({ name: 'family_id', type: 'uuid' })
  familyId!: string;

  /** HMAC-SHA256 hex of the random token (keyed with JWT_REFRESH_SECRET), so it can be looked up. */
  @Index('uq_refresh_tokens_token_hash', { unique: true })
  @Column({ name: 'token_hash', type: 'char', length: 64 })
  tokenHash!: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;

  @Column({ name: 'revoked_reason', type: 'varchar', length: 16, nullable: true })
  revokedReason!: RevokedReason | null;

  /**
   * First time this already-rotated token was presented inside the grace window.
   * A second such presentation is treated as reuse.
   */
  @Column({ name: 'race_seen_at', type: 'timestamptz', nullable: true })
  raceSeenAt!: Date | null;

  /** The token that replaced this one on rotation. */
  @Column({ name: 'replaced_by_id', type: 'uuid', nullable: true })
  replacedById!: string | null;

  @ManyToOne(() => RefreshToken, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'replaced_by_id',
    foreignKeyConstraintName: 'fk_refresh_tokens_replaced_by',
  })
  replacedBy!: Relation<RefreshToken> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
