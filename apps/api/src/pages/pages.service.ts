import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PAGE_SEARCH_LIMIT,
  type Page,
  type PageDetail,
  type PageSearchResult,
  type PageSummary,
  type PageTreeNode,
} from '@notion/shared';
import type { EntityManager } from 'typeorm';
import type { CreatePageDto } from './dto/create-page.dto.js';
import type { MovePageDto } from './dto/move-page.dto.js';
import type { UpdatePageDto } from './dto/update-page.dto.js';
import { containsPattern } from './like-escape.js';
import { buildTree } from './page-tree.js';
import { PagesRepository, type PagePatch, type PageRef } from './pages.repository.js';
import { extractPlainText } from './plain-text.js';
import { insertAt } from './positions.js';

/**
 * Invariant kept by every method: a live page's parent is live (or it is a root page),
 * so every descendant of an archived page is archived. Pages of another user are
 * indistinguishable from missing ones (404).
 */
@Injectable()
export class PagesService {
  constructor(private readonly pages: PagesRepository) {}

  async getTree(ownerId: string): Promise<PageTreeNode[]> {
    return buildTree(await this.pages.listLive(ownerId));
  }

  async getById(ownerId: string, id: string): Promise<PageDetail> {
    const page = await this.pages.findPage(ownerId, id);
    if (!page) throw notFound();
    const breadcrumbs = await this.pages.findBreadcrumbs(ownerId, id);
    return { ...page, breadcrumbs };
  }

  create(ownerId: string, dto: CreatePageDto): Promise<Page> {
    const parentId = dto.parentId ?? null;
    return this.pages.transaction(ownerId, async (manager) => {
      if (parentId !== null) await this.requireLive(manager, ownerId, parentId, 'Parent page');
      return this.pages.insert(manager, ownerId, parentId, dto.title ?? '');
    });
  }

  async update(ownerId: string, id: string, dto: UpdatePageDto): Promise<Page> {
    const patch: PagePatch = {};
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.icon !== undefined) patch.icon = dto.icon;
    if (dto.coverUrl !== undefined) patch.coverUrl = dto.coverUrl;
    if (dto.content !== undefined) {
      patch.content = dto.content;
      patch.searchText = extractPlainText(dto.content ?? []);
    }

    if (Object.keys(patch).length === 0) {
      // Nothing to change: return the page without bumping updated_at (409 like any PATCH).
      const page = await this.pages.findPage(ownerId, id);
      if (!page) throw notFound();
      if (page.isArchived) throw new ConflictException('Page is archived');
      return page;
    }

    const updated = await this.pages.update(ownerId, id, patch);
    if (updated) return updated;
    const ref = await this.pages.findRef(ownerId, id);
    if (!ref) throw notFound();
    throw new ConflictException('Page is archived');
  }

  move(ownerId: string, id: string, dto: MovePageDto): Promise<PageSummary> {
    return this.pages.transaction(ownerId, async (manager) => {
      const page = await this.requireLive(manager, ownerId, id, 'Page');
      const parentId = dto.parentId;

      if (parentId !== null) {
        if (parentId === id) throw new BadRequestException('A page cannot be moved into itself');
        await this.requireLive(manager, ownerId, parentId, 'Parent page');
        if (await this.pages.isSelfOrDescendant(manager, ownerId, id, parentId)) {
          throw new BadRequestException('A page cannot be moved into its own descendant');
        }
      }

      const siblings = await this.pages.liveChildIds(manager, ownerId, parentId, id);
      const { ids } = insertAt(siblings, id, dto.position);

      if (page.parentId !== parentId) await this.pages.setParent(manager, ownerId, id, parentId);
      // Writes only rows whose position changes, so a no-op move writes nothing.
      await this.pages.setPositions(manager, ownerId, ids);
      if (page.parentId !== parentId) await this.pages.renumber(manager, ownerId, [page.parentId]);
      return this.summary(manager, ownerId, id);
    });
  }

  archive(ownerId: string, id: string): Promise<PageSummary> {
    return this.pages.transaction(ownerId, async (manager) => {
      const page = await this.requireExisting(manager, ownerId, id);
      if (!page.isArchived) {
        await this.pages.archiveSubtree(manager, ownerId, id);
        // Close the gap among the remaining live siblings. Positions inside the archived
        // subtree are kept so a restore brings back the same order.
        await this.pages.renumber(manager, ownerId, [page.parentId]);
      }
      return this.summary(manager, ownerId, id);
    });
  }

  restore(ownerId: string, id: string): Promise<PageSummary> {
    return this.pages.transaction(ownerId, async (manager) => {
      const page = await this.requireExisting(manager, ownerId, id);
      if (page.isArchived) {
        // Back under the old parent when it is live, otherwise at the root; always last.
        let parentId = page.parentId;
        if (parentId !== null) {
          const parent = await this.pages.findRef(ownerId, parentId, manager);
          if (!parent || parent.isArchived) parentId = null;
        }
        const position = await this.pages.nextPosition(manager, ownerId, parentId);
        const restored = await this.pages.restoreBatch(manager, ownerId, id);
        await this.pages.setParentAndPosition(manager, ownerId, id, parentId, position);
        // Restored groups may have gaps where a member was restored on its own earlier.
        await this.pages.renumber(manager, ownerId, restored);
      }
      return this.summary(manager, ownerId, id);
    });
  }

  listTrash(ownerId: string): Promise<PageSummary[]> {
    return this.pages.listTrash(ownerId);
  }

  remove(ownerId: string, id: string): Promise<void> {
    return this.pages.transaction(ownerId, async (manager) => {
      const page = await this.requireExisting(manager, ownerId, id);
      if (!page.isArchived) throw new ConflictException('Only archived pages can be deleted');
      // Defensive: by the invariant the whole subtree is archived.
      if ((await this.pages.countLiveInSubtree(manager, ownerId, id)) > 0) {
        throw new ConflictException('Page has live descendants');
      }
      await this.pages.delete(manager, ownerId, id);
    });
  }

  search(ownerId: string, query: string): Promise<PageSearchResult[]> {
    return this.pages.search(ownerId, containsPattern(query), PAGE_SEARCH_LIMIT);
  }

  private async requireExisting(
    manager: EntityManager,
    ownerId: string,
    id: string,
    label = 'Page',
  ): Promise<PageRef> {
    const page = await this.pages.findRef(ownerId, id, manager);
    if (!page) throw notFound(label);
    return page;
  }

  private async requireLive(
    manager: EntityManager,
    ownerId: string,
    id: string,
    label: string,
  ): Promise<PageRef> {
    const page = await this.requireExisting(manager, ownerId, id, label);
    if (page.isArchived) throw new ConflictException(`${label} is archived`);
    return page;
  }

  private async summary(manager: EntityManager, ownerId: string, id: string): Promise<PageSummary> {
    const page = await this.pages.findSummary(ownerId, id, manager);
    if (!page) throw notFound();
    return page;
  }
}

function notFound(label = 'Page'): NotFoundException {
  return new NotFoundException(`${label} not found`);
}
