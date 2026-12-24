import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Page, PageSummary } from '@notion/shared';
import type { EntityManager } from 'typeorm';
import type { PageRef, PagesRepository } from './pages.repository.js';
import { PagesService } from './pages.service.js';

const OWNER = 'owner-1';
const manager = { tx: true } as unknown as EntityManager;

const summary = (id: string): PageSummary => ({
  id,
  parentId: null,
  title: '',
  icon: null,
  position: 0,
  isArchived: false,
  archivedAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
});

/** Repository mock over an in-memory set of refs (only what the service reads). */
function setup(refs: PageRef[] = []) {
  const byId = new Map(refs.map((r) => [r.id, r]));
  const calls: string[] = [];
  const repo = {
    transaction: vi.fn(async (_owner: string, fn: (m: EntityManager) => Promise<unknown>) => {
      calls.push('lock');
      return fn(manager);
    }),
    findRef: vi.fn(async (_owner: string, id: string) => {
      calls.push(`findRef:${id}`);
      return byId.get(id) ?? null;
    }),
    findPage: vi.fn(async (): Promise<Page | null> => null),
    findBreadcrumbs: vi.fn(async () => []),
    findSummary: vi.fn(async (_owner: string, id: string) => summary(id)),
    listLive: vi.fn(async () => []),
    insert: vi.fn(async () => ({}) as Page),
    update: vi.fn(async (): Promise<Page | null> => null),
    isSelfOrDescendant: vi.fn(async () => false),
    liveChildIds: vi.fn(async (): Promise<string[]> => []),
    setParent: vi.fn(async () => undefined),
    setPositions: vi.fn(async () => undefined),
    renumber: vi.fn(async () => undefined),
    archiveSubtree: vi.fn(async () => []),
    restoreBatch: vi.fn(async (): Promise<string[]> => []),
    nextPosition: vi.fn(async () => 0),
    setParentAndPosition: vi.fn(async () => undefined),
    countLiveInSubtree: vi.fn(async () => 0),
    delete: vi.fn(async () => undefined),
    listTrash: vi.fn(async () => []),
    search: vi.fn(async () => []),
  };
  const service = new PagesService(repo as unknown as PagesRepository);
  return { service, repo, calls };
}

const live = (id: string, parentId: string | null = null): PageRef => ({
  id,
  parentId,
  isArchived: false,
});
const archived = (id: string, parentId: string | null = null): PageRef => ({
  id,
  parentId,
  isArchived: true,
});

describe('PagesService', () => {
  describe('ownership (foreign = missing = 404)', () => {
    it('get, update, move, archive, restore and delete give 404 for an unknown id', async () => {
      const { service } = setup();
      await expect(service.getById(OWNER, 'x')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.update(OWNER, 'x', { title: 't' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.update(OWNER, 'x', {})).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.move(OWNER, 'x', { parentId: null, position: 0 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.archive(OWNER, 'x')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.restore(OWNER, 'x')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.remove(OWNER, 'x')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('scopes every repository call to the owner', async () => {
      const { service, repo } = setup([live('a')]);
      await service.archive(OWNER, 'a');
      expect(repo.transaction).toHaveBeenCalledWith(OWNER, expect.any(Function));
      expect(repo.findRef).toHaveBeenCalledWith(OWNER, 'a', manager);
      expect(repo.archiveSubtree).toHaveBeenCalledWith(manager, OWNER, 'a');
    });

    it('create under a foreign or missing parent gives 404, under an archived one 409', async () => {
      const { service, repo } = setup([archived('arch')]);
      await expect(service.create(OWNER, { parentId: 'foreign' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.create(OWNER, { parentId: 'arch' })).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(repo.insert).not.toHaveBeenCalled();
    });

    it('create at the root inserts with an empty default title', async () => {
      const { service, repo } = setup();
      await service.create(OWNER, {});
      expect(repo.insert).toHaveBeenCalledWith(manager, OWNER, null, '');
    });
  });

  describe('update', () => {
    it('gives 409 for an archived page', async () => {
      const { service } = setup([archived('a')]);
      await expect(service.update(OWNER, 'a', { title: 't' })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('writes search text together with content', async () => {
      const { service, repo } = setup([live('a')]);
      repo.update.mockResolvedValueOnce({} as Page);
      const content = [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }];
      await service.update(OWNER, 'a', { content, icon: null });
      expect(repo.update).toHaveBeenCalledWith(OWNER, 'a', {
        content,
        icon: null,
        searchText: 'hi',
      });
    });

    it('clears search text when content is cleared', async () => {
      const { service, repo } = setup([live('a')]);
      repo.update.mockResolvedValueOnce({} as Page);
      await service.update(OWNER, 'a', { content: null });
      expect(repo.update).toHaveBeenCalledWith(OWNER, 'a', { content: null, searchText: '' });
    });
  });

  describe('move', () => {
    it('takes the owner lock before reading anything', async () => {
      const { service, calls } = setup([live('a'), live('b')]);
      await service.move(OWNER, 'a', { parentId: 'b', position: 0 });
      expect(calls[0]).toBe('lock');
    });

    it('rejects moving a page into itself (400)', async () => {
      const { service, repo } = setup([live('a')]);
      await expect(service.move(OWNER, 'a', { parentId: 'a', position: 0 })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repo.setPositions).not.toHaveBeenCalled();
    });

    it('rejects moving a page into its descendant (400) and writes nothing', async () => {
      const { service, repo } = setup([live('a'), live('grandchild', 'child')]);
      repo.isSelfOrDescendant.mockResolvedValueOnce(true);
      await expect(
        service.move(OWNER, 'a', { parentId: 'grandchild', position: 0 }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.isSelfOrDescendant).toHaveBeenCalledWith(manager, OWNER, 'a', 'grandchild');
      expect(repo.setParent).not.toHaveBeenCalled();
      expect(repo.setPositions).not.toHaveBeenCalled();
    });

    it('gives 404 for a foreign or missing target parent', async () => {
      const { service } = setup([live('a')]);
      await expect(
        service.move(OWNER, 'a', { parentId: 'foreign', position: 0 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('gives 409 for an archived page or an archived target parent', async () => {
      const { service } = setup([archived('a'), live('b'), archived('c')]);
      await expect(
        service.move(OWNER, 'a', { parentId: null, position: 0 }),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(service.move(OWNER, 'b', { parentId: 'c', position: 0 })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('reorders within the same parent without renumbering another group', async () => {
      const { service, repo } = setup([live('a', 'p'), live('p')]);
      repo.liveChildIds.mockResolvedValueOnce(['b', 'c']);
      await service.move(OWNER, 'a', { parentId: 'p', position: 1 });
      expect(repo.liveChildIds).toHaveBeenCalledWith(manager, OWNER, 'p', 'a');
      expect(repo.setPositions).toHaveBeenCalledWith(manager, OWNER, ['b', 'a', 'c']);
      expect(repo.setParent).not.toHaveBeenCalled();
      expect(repo.renumber).not.toHaveBeenCalled();
    });

    it('moves across parents, clamps the position and renumbers the old group', async () => {
      const { service, repo } = setup([live('a', 'old'), live('new'), live('old')]);
      repo.liveChildIds.mockResolvedValueOnce(['x', 'y']);
      await service.move(OWNER, 'a', { parentId: 'new', position: 999 });
      expect(repo.setParent).toHaveBeenCalledWith(manager, OWNER, 'a', 'new');
      expect(repo.setPositions).toHaveBeenCalledWith(manager, OWNER, ['x', 'y', 'a']);
      expect(repo.renumber).toHaveBeenCalledWith(manager, OWNER, ['old']);
    });

    it('moves to the root without a cycle check', async () => {
      const { service, repo } = setup([live('a', 'old'), live('old')]);
      await service.move(OWNER, 'a', { parentId: null, position: 0 });
      expect(repo.isSelfOrDescendant).not.toHaveBeenCalled();
      expect(repo.setParent).toHaveBeenCalledWith(manager, OWNER, 'a', null);
      expect(repo.renumber).toHaveBeenCalledWith(manager, OWNER, ['old']);
    });
  });

  describe('archive / restore cascade', () => {
    it('archives the subtree and renumbers the old sibling group', async () => {
      const { service, repo } = setup([live('a', 'p')]);
      await service.archive(OWNER, 'a');
      expect(repo.archiveSubtree).toHaveBeenCalledWith(manager, OWNER, 'a');
      expect(repo.renumber).toHaveBeenCalledWith(manager, OWNER, ['p']);
    });

    it('is idempotent for an already archived page', async () => {
      const { service, repo } = setup([archived('a')]);
      await service.archive(OWNER, 'a');
      expect(repo.archiveSubtree).not.toHaveBeenCalled();
    });

    it('restores under a live parent at the end and renumbers restored groups', async () => {
      const { service, repo } = setup([archived('a', 'p'), live('p')]);
      repo.nextPosition.mockResolvedValueOnce(4);
      repo.restoreBatch.mockResolvedValueOnce(['a', 'c1']);
      await service.restore(OWNER, 'a');
      expect(repo.nextPosition).toHaveBeenCalledWith(manager, OWNER, 'p');
      expect(repo.restoreBatch).toHaveBeenCalledWith(manager, OWNER, 'a');
      expect(repo.setParentAndPosition).toHaveBeenCalledWith(manager, OWNER, 'a', 'p', 4);
      expect(repo.renumber).toHaveBeenCalledWith(manager, OWNER, ['a', 'c1']);
    });

    it('restores to the root when the parent is archived', async () => {
      const { service, repo } = setup([archived('a', 'p'), archived('p')]);
      await service.restore(OWNER, 'a');
      expect(repo.nextPosition).toHaveBeenCalledWith(manager, OWNER, null);
      expect(repo.setParentAndPosition).toHaveBeenCalledWith(manager, OWNER, 'a', null, 0);
    });

    it('does nothing when restoring a live page', async () => {
      const { service, repo } = setup([live('a')]);
      await service.restore(OWNER, 'a');
      expect(repo.restoreBatch).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('gives 409 for a live page', async () => {
      const { service, repo } = setup([live('a')]);
      await expect(service.remove(OWNER, 'a')).rejects.toBeInstanceOf(ConflictException);
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('gives 409 when the subtree still has live pages', async () => {
      const { service, repo } = setup([archived('a')]);
      repo.countLiveInSubtree.mockResolvedValueOnce(1);
      await expect(service.remove(OWNER, 'a')).rejects.toBeInstanceOf(ConflictException);
    });

    it('deletes an archived page', async () => {
      const { service, repo } = setup([archived('a')]);
      await service.remove(OWNER, 'a');
      expect(repo.delete).toHaveBeenCalledWith(manager, OWNER, 'a');
    });
  });

  it('search escapes wildcards and limits results', async () => {
    const { service, repo } = setup();
    await service.search(OWNER, '50%');
    expect(repo.search).toHaveBeenCalledWith(OWNER, '%50\\%%', 20);
  });
});
