import { Injectable } from '@nestjs/common';
import type { Breadcrumb, Page, PageContent, PageSearchResult, PageSummary } from '@notion/shared';
import { DataSource, type EntityManager } from 'typeorm';
import type { PageTreeRow } from './page-tree.js';

/**
 * All page SQL lives here. Every statement, including each recursive CTE step, filters by
 * `owner_id`, so a foreign id behaves exactly like a missing one.
 *
 * Structural writes are raw SQL on purpose: TypeORM's update builders set `updated_at`
 * automatically, and renumbering siblings must not mark them as edited.
 *
 * UPDATE/DELETE ... RETURNING is wrapped in `WITH ... SELECT` because TypeORM returns
 * `[rows, count]` for UPDATE/DELETE commands but plain rows for SELECT.
 */

/** Minimal state for structural decisions. */
export interface PageRef {
  id: string;
  parentId: string | null;
  isArchived: boolean;
}

export interface PagePatch {
  title?: string;
  icon?: string | null;
  coverUrl?: string | null;
  content?: PageContent | null;
  searchText?: string;
}

interface PageRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  title: string;
  icon: string | null;
  cover_url: string | null;
  content: PageContent | null;
  position: number;
  is_archived: boolean;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

type SummaryRow = Pick<
  PageRow,
  'id' | 'parent_id' | 'title' | 'icon' | 'position' | 'is_archived' | 'archived_at' | 'updated_at'
>;

const PAGE_COLUMNS = `id, owner_id, parent_id, title, icon, cover_url, content, position,
  is_archived, archived_at, created_at, updated_at`;
const SUMMARY_COLUMNS = `id, parent_id, title, icon, position, is_archived, archived_at, updated_at`;

const iso = (date: Date | string): string => new Date(date).toISOString();

function toSummary(row: SummaryRow): PageSummary {
  return {
    id: row.id,
    parentId: row.parent_id,
    title: row.title,
    icon: row.icon,
    position: row.position,
    isArchived: row.is_archived,
    archivedAt: row.archived_at === null ? null : iso(row.archived_at),
    updatedAt: iso(row.updated_at),
  };
}

function toPage(row: PageRow): Page {
  return {
    ...toSummary(row),
    ownerId: row.owner_id,
    coverUrl: row.cover_url,
    content: row.content,
    createdAt: iso(row.created_at),
  };
}

/** Same-owner subtree of `$1` (owner `$2`), the start page included. */
const SUBTREE_CTE = `
  WITH RECURSIVE sub AS (
    SELECT id FROM pages WHERE id = $1 AND owner_id = $2
    UNION ALL
    SELECT c.id FROM pages c JOIN sub s ON c.parent_id = s.id WHERE c.owner_id = $2
  ) CYCLE id SET is_cycle USING path`;

@Injectable()
export class PagesRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Runs `fn` in a transaction holding the owner's page lock. Every structural change
   * (create, move, archive, restore, delete) goes through here, so sibling positions and
   * cycle checks never race: two moves A->B and B->A cannot both pass their check.
   */
  transaction<T>(ownerId: string, fn: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtextextended('pages:' || $1, 0))`, [
        ownerId,
      ]);
      return fn(manager);
    });
  }

  private get reader(): EntityManager {
    return this.dataSource.manager;
  }

  async findRef(
    ownerId: string,
    id: string,
    manager: EntityManager = this.reader,
  ): Promise<PageRef | null> {
    const rows = (await manager.query(
      `SELECT id, parent_id, is_archived FROM pages WHERE id = $1 AND owner_id = $2`,
      [id, ownerId],
    )) as Pick<PageRow, 'id' | 'parent_id' | 'is_archived'>[];
    const row = rows[0];
    return row ? { id: row.id, parentId: row.parent_id, isArchived: row.is_archived } : null;
  }

  async findPage(ownerId: string, id: string): Promise<Page | null> {
    const rows = (await this.reader.query(
      `SELECT ${PAGE_COLUMNS} FROM pages WHERE id = $1 AND owner_id = $2`,
      [id, ownerId],
    )) as PageRow[];
    return rows[0] ? toPage(rows[0]) : null;
  }

  async findSummary(
    ownerId: string,
    id: string,
    manager: EntityManager = this.reader,
  ): Promise<PageSummary | null> {
    const rows = (await manager.query(
      `SELECT ${SUMMARY_COLUMNS} FROM pages WHERE id = $1 AND owner_id = $2`,
      [id, ownerId],
    )) as SummaryRow[];
    return rows[0] ? toSummary(rows[0]) : null;
  }

  /** Ancestors of a page, root first (the page itself excluded). */
  async findBreadcrumbs(ownerId: string, id: string): Promise<Breadcrumb[]> {
    return (await this.reader.query(
      `WITH RECURSIVE anc AS (
         SELECT id, parent_id, title, icon, 0 AS depth FROM pages WHERE id = $1 AND owner_id = $2
         UNION ALL
         SELECT p.id, p.parent_id, p.title, p.icon, a.depth + 1
         FROM pages p JOIN anc a ON p.id = a.parent_id WHERE p.owner_id = $2
       ) CYCLE id SET is_cycle USING path
       SELECT id, title, icon FROM anc WHERE depth > 0 AND NOT is_cycle ORDER BY depth DESC`,
      [id, ownerId],
    )) as Breadcrumb[];
  }

  /** Live pages for the sidebar; never selects `content`. */
  async listLive(ownerId: string): Promise<PageTreeRow[]> {
    const rows = (await this.reader.query(
      `SELECT id, parent_id, title, icon, position FROM pages
       WHERE owner_id = $1 AND is_archived = false
       ORDER BY parent_id NULLS FIRST, position, id`,
      [ownerId],
    )) as Pick<PageRow, 'id' | 'parent_id' | 'title' | 'icon' | 'position'>[];
    return rows.map((r) => ({
      id: r.id,
      parentId: r.parent_id,
      title: r.title,
      icon: r.icon,
      position: r.position,
    }));
  }

  /** Appends a page after its live siblings. Call inside `transaction`. */
  async insert(
    manager: EntityManager,
    ownerId: string,
    parentId: string | null,
    title: string,
  ): Promise<Page> {
    const rows = (await manager.query(
      `INSERT INTO pages (owner_id, parent_id, title, position)
       VALUES ($1, $2, $3, (
         SELECT COALESCE(MAX(position) + 1, 0) FROM pages
         WHERE owner_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND is_archived = false
       ))
       RETURNING ${PAGE_COLUMNS}`,
      [ownerId, parentId, title],
    )) as PageRow[];
    return toPage(rows[0]!);
  }

  /**
   * Updates a live page and bumps `updated_at`. Returns null when the page is missing,
   * foreign or archived (one statement, so it cannot race with archive).
   */
  async update(ownerId: string, id: string, patch: PagePatch): Promise<Page | null> {
    const sets: string[] = [];
    const params: unknown[] = [id, ownerId];
    const set = (column: string, value: unknown, cast = '') => {
      params.push(value);
      sets.push(`${column} = $${params.length}${cast}`);
    };
    if (patch.title !== undefined) set('title', patch.title);
    if (patch.icon !== undefined) set('icon', patch.icon);
    if (patch.coverUrl !== undefined) set('cover_url', patch.coverUrl);
    if (patch.content !== undefined) {
      set('content', patch.content === null ? null : JSON.stringify(patch.content), '::jsonb');
    }
    if (patch.searchText !== undefined) set('search_text', patch.searchText);
    sets.push('updated_at = now()');

    const rows = (await this.reader.query(
      `WITH u AS (
         UPDATE pages SET ${sets.join(', ')}
         WHERE id = $1 AND owner_id = $2 AND is_archived = false
         RETURNING ${PAGE_COLUMNS}
       ) SELECT * FROM u`,
      params,
    )) as PageRow[];
    return rows[0] ? toPage(rows[0]) : null;
  }

  /** True when `nodeId` is `rootId` or one of its descendants (walks up from `nodeId`). */
  async isSelfOrDescendant(
    manager: EntityManager,
    ownerId: string,
    rootId: string,
    nodeId: string,
  ): Promise<boolean> {
    const rows = (await manager.query(
      `WITH RECURSIVE anc AS (
         SELECT id, parent_id FROM pages WHERE id = $1 AND owner_id = $2
         UNION ALL
         SELECT p.id, p.parent_id FROM pages p JOIN anc a ON p.id = a.parent_id
         WHERE p.owner_id = $2
       ) CYCLE id SET is_cycle USING path
       SELECT 1 FROM anc WHERE id = $3 LIMIT 1`,
      [nodeId, ownerId, rootId],
    )) as unknown[];
    return rows.length > 0;
  }

  /** Ids of the live children of `parentId` (null = root), in order, without `excludeId`. */
  async liveChildIds(
    manager: EntityManager,
    ownerId: string,
    parentId: string | null,
    excludeId: string,
  ): Promise<string[]> {
    const rows = (await manager.query(
      `SELECT id FROM pages
       WHERE owner_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND is_archived = false AND id <> $3
       ORDER BY position, created_at, id`,
      [ownerId, parentId, excludeId],
    )) as { id: string }[];
    return rows.map((r) => r.id);
  }

  async setParent(
    manager: EntityManager,
    ownerId: string,
    id: string,
    parentId: string | null,
  ): Promise<void> {
    await manager.query(`UPDATE pages SET parent_id = $3 WHERE id = $1 AND owner_id = $2`, [
      id,
      ownerId,
      parentId,
    ]);
  }

  /** Sets `position = index` for each id; only rows whose position changes are written. */
  async setPositions(
    manager: EntityManager,
    ownerId: string,
    ids: readonly string[],
  ): Promise<void> {
    if (ids.length === 0) return;
    await manager.query(
      `UPDATE pages p SET position = v.pos - 1
       FROM unnest($1::uuid[]) WITH ORDINALITY AS v(id, pos)
       WHERE p.id = v.id AND p.owner_id = $2 AND p.position <> v.pos - 1`,
      [ids, ownerId],
    );
  }

  /** Renumbers the live children of each parent densely (0..n-1). `null` = root group. */
  async renumber(
    manager: EntityManager,
    ownerId: string,
    parentIds: readonly (string | null)[],
  ): Promise<void> {
    const ids = parentIds.filter((p): p is string => p !== null);
    const includeRoot = parentIds.includes(null);
    if (ids.length === 0 && !includeRoot) return;
    await manager.query(
      `UPDATE pages p SET position = r.rn - 1
       FROM (
         SELECT id, ROW_NUMBER() OVER (PARTITION BY parent_id ORDER BY position, created_at, id) AS rn
         FROM pages
         WHERE owner_id = $1 AND is_archived = false
           AND (parent_id = ANY($2::uuid[]) OR ($3::boolean AND parent_id IS NULL))
       ) r
       WHERE p.id = r.id AND p.position <> r.rn - 1`,
      [ownerId, ids, includeRoot],
    );
  }

  /**
   * Archives a live page and its live descendants as one batch: every row gets the same
   * `archived_at`, read once after the owner lock (so trash order matches commit order;
   * `clock_timestamp()` is evaluated once in its CTE). Pages archived earlier keep their own
   * timestamp. Returns the archived ids.
   */
  async archiveSubtree(manager: EntityManager, ownerId: string, id: string): Promise<string[]> {
    const rows = (await manager.query(
      `WITH RECURSIVE sub AS (
         SELECT id FROM pages WHERE id = $1 AND owner_id = $2 AND is_archived = false
         UNION ALL
         SELECT c.id FROM pages c JOIN sub s ON c.parent_id = s.id
         WHERE c.owner_id = $2 AND c.is_archived = false
       ) CYCLE id SET is_cycle USING path,
       t AS (SELECT clock_timestamp() AS ts),
       u AS (
         UPDATE pages SET is_archived = true, archived_at = (SELECT ts FROM t)
         WHERE owner_id = $2 AND is_archived = false AND id IN (SELECT id FROM sub)
         RETURNING id
       )
       SELECT id FROM u`,
      [id, ownerId],
    )) as { id: string }[];
    return rows.map((r) => r.id);
  }

  /**
   * Restores an archived page and the descendants archived in the same batch (same
   * `archived_at`, compared in SQL so no precision is lost). Returns the restored ids.
   */
  async restoreBatch(manager: EntityManager, ownerId: string, id: string): Promise<string[]> {
    const rows = (await manager.query(
      `WITH RECURSIVE sub AS (
         SELECT id, archived_at FROM pages WHERE id = $1 AND owner_id = $2 AND is_archived = true
         UNION ALL
         SELECT c.id, c.archived_at FROM pages c JOIN sub s ON c.parent_id = s.id
         WHERE c.owner_id = $2 AND c.is_archived = true AND c.archived_at = s.archived_at
       ) CYCLE id SET is_cycle USING path,
       u AS (
         UPDATE pages SET is_archived = false, archived_at = NULL
         WHERE owner_id = $2 AND id IN (SELECT id FROM sub)
         RETURNING id
       )
       SELECT id FROM u`,
      [id, ownerId],
    )) as { id: string }[];
    return rows.map((r) => r.id);
  }

  /** Next free position in a live sibling group. */
  async nextPosition(
    manager: EntityManager,
    ownerId: string,
    parentId: string | null,
  ): Promise<number> {
    const rows = (await manager.query(
      `SELECT COALESCE(MAX(position) + 1, 0)::int AS next FROM pages
       WHERE owner_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND is_archived = false`,
      [ownerId, parentId],
    )) as { next: number }[];
    return rows[0]?.next ?? 0;
  }

  async setParentAndPosition(
    manager: EntityManager,
    ownerId: string,
    id: string,
    parentId: string | null,
    position: number,
  ): Promise<void> {
    await manager.query(
      `UPDATE pages SET parent_id = $3, position = $4 WHERE id = $1 AND owner_id = $2`,
      [id, ownerId, parentId, position],
    );
  }

  /** Live pages in the subtree of `id`; must be 0 before a permanent delete. */
  async countLiveInSubtree(manager: EntityManager, ownerId: string, id: string): Promise<number> {
    const rows = (await manager.query(
      `${SUBTREE_CTE}
       SELECT COUNT(*)::int AS count FROM pages
       WHERE owner_id = $2 AND is_archived = false AND id IN (SELECT id FROM sub)`,
      [id, ownerId],
    )) as { count: number }[];
    return rows[0]?.count ?? 0;
  }

  /** Deletes a page; its descendants go with it through the FK cascade. */
  async delete(manager: EntityManager, ownerId: string, id: string): Promise<void> {
    await manager.query(`DELETE FROM pages WHERE id = $1 AND owner_id = $2`, [id, ownerId]);
  }

  /**
   * Trash roots: archived pages whose parent is live, missing, or archived in another batch.
   * Children archived together with their parent are restored with it, so they are not listed.
   */
  async listTrash(ownerId: string): Promise<PageSummary[]> {
    const rows = (await this.reader.query(
      `SELECT p.id, p.parent_id, p.title, p.icon, p.position, p.is_archived, p.archived_at, p.updated_at
       FROM pages p
       LEFT JOIN pages par ON par.id = p.parent_id AND par.owner_id = p.owner_id
       WHERE p.owner_id = $1 AND p.is_archived = true
         AND (par.id IS NULL OR par.is_archived = false OR par.archived_at <> p.archived_at)
       ORDER BY p.archived_at DESC, p.id
       LIMIT 200`,
      [ownerId],
    )) as SummaryRow[];
    return rows.map(toSummary);
  }

  /** Live pages whose title or body text contains the pattern; title matches first. */
  async search(ownerId: string, pattern: string, limit: number): Promise<PageSearchResult[]> {
    const rows = (await this.reader.query(
      `SELECT id, parent_id, title, icon, updated_at FROM pages
       WHERE owner_id = $1 AND is_archived = false
         AND (title ILIKE $2 ESCAPE '\\' OR search_text ILIKE $2 ESCAPE '\\')
       ORDER BY (title ILIKE $2 ESCAPE '\\') DESC, updated_at DESC, id
       LIMIT $3`,
      [ownerId, pattern, limit],
    )) as Pick<PageRow, 'id' | 'parent_id' | 'title' | 'icon' | 'updated_at'>[];
    return rows.map((r) => ({
      id: r.id,
      parentId: r.parent_id,
      title: r.title,
      icon: r.icon,
      updatedAt: iso(r.updated_at),
    }));
  }
}
