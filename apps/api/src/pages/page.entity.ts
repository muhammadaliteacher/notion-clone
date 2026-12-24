import type { PageContent } from '@notion/shared';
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
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../users/user.entity.js';

@Entity({ name: 'pages' })
// Sidebar: ordered children of a parent (NULL parent = root pages); also the sibling set for reordering.
@Index('idx_pages_owner_parent_position', ['ownerId', 'parentId', 'position'])
// Trash listing and "all live pages" (search, quick switcher).
@Index('idx_pages_owner_archived', ['ownerId', 'isArchived'])
// Target of the composite parent FK below.
@Unique('uq_pages_id_owner', ['id', 'ownerId'])
@Check('chk_pages_parent_not_self', `"parent_id" IS NULL OR "parent_id" <> "id"`)
@Check('chk_pages_archived_consistent', `"is_archived" = ("archived_at" IS NOT NULL)`)
@Check('chk_pages_position_nonneg', `"position" >= 0`)
export class Page {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'pk_pages' })
  id!: string;

  @Column({ name: 'owner_id', type: 'uuid' })
  ownerId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'owner_id', foreignKeyConstraintName: 'fk_pages_owner' })
  owner!: Relation<User>;

  // FK columns are not indexed automatically; cascade deletes and subtree queries filter by parent_id.
  @Index('idx_pages_parent')
  @Column({ name: 'parent_id', type: 'uuid', nullable: true })
  parentId!: string | null;

  // Composite FK (parent_id, owner_id) -> (id, owner_id): a parent must belong to the same owner.
  // MATCH SIMPLE skips the check when parent_id is NULL, so root pages are allowed.
  @ManyToOne(() => Page, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn([
    { name: 'parent_id', referencedColumnName: 'id', foreignKeyConstraintName: 'fk_pages_parent' },
    { name: 'owner_id', referencedColumnName: 'ownerId' },
  ])
  parent!: Relation<Page> | null;

  @Column({ name: 'title', type: 'text', default: '' })
  title!: string;

  @Column({ name: 'icon', type: 'text', nullable: true })
  icon!: string | null;

  @Column({ name: 'cover_url', type: 'text', nullable: true })
  coverUrl!: string | null;

  /** BlockNote document (array of blocks). */
  @Column({ name: 'content', type: 'jsonb', nullable: true })
  content!: PageContent | null;

  /** Plain text of `content` for search; written by the app together with `content`. */
  @Column({ name: 'search_text', type: 'text', default: '', select: false })
  searchText!: string;

  /** Dense 0..n-1 order among siblings; renumbered in a transaction on move. */
  @Column({ name: 'position', type: 'integer', default: 0 })
  position!: number;

  @Column({ name: 'is_archived', type: 'boolean', default: false })
  isArchived!: boolean;

  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
