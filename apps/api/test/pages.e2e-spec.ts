import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  AuthResponse,
  Page,
  PageDetail,
  PageSearchResult,
  PageSummary,
  PageTreeNode,
} from '@notion/shared';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { createTestApp, ORIGIN } from './app.js';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';

describe('Pages (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let ann: string;
  let bob: string;
  const http = () => request(app.getHttpServer());

  const register = async (email: string): Promise<string> => {
    const res = await http()
      .post('/api/auth/register')
      .set('Origin', ORIGIN)
      .send({ email, password: 'correct-horse', name: email })
      .expect(201);
    return (res.body as AuthResponse).accessToken;
  };

  const as = (token: string) => ({
    get: (url: string) => http().get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string, body?: object) =>
      http().post(url).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object) =>
      http().patch(url).set('Authorization', `Bearer ${token}`).send(body),
    delete: (url: string) => http().delete(url).set('Authorization', `Bearer ${token}`),
  });

  const create = async (token: string, body: object = {}): Promise<Page> =>
    (await as(token).post('/api/pages', body).expect(201)).body as Page;
  const tree = async (token: string): Promise<PageTreeNode[]> =>
    (await as(token).get('/api/pages/tree').expect(200)).body as PageTreeNode[];
  const trash = async (token: string): Promise<PageSummary[]> =>
    (await as(token).get('/api/pages/trash').expect(200)).body as PageSummary[];
  const move = (token: string, id: string, parentId: string | null, position: number) =>
    as(token).patch(`/api/pages/${id}/move`, { parentId, position });
  /** id -> [parentId, position] for the owner's pages, straight from the database. */
  const positions = async (ids: string[]) => {
    const rows = (await db.query(
      `SELECT id, parent_id, position FROM pages WHERE id = ANY($1::uuid[])`,
      [ids],
    )) as { id: string; parent_id: string | null; position: number }[];
    return Object.fromEntries(rows.map((r) => [r.id, [r.parent_id, r.position]]));
  };
  const childIds = (nodes: PageTreeNode[]) => nodes.map((n) => n.title);

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
    ann = await register('ann@example.com');
    bob = await register('bob@example.com');
  });

  beforeEach(async () => {
    await db.query('DELETE FROM pages');
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires auth on every route', async () => {
    await http().get('/api/pages/tree').expect(401);
    await http().get('/api/pages/trash').expect(401);
    await http().get('/api/pages/search?q=a').expect(401);
    await http().get(`/api/pages/${MISSING_ID}`).expect(401);
    await http().post('/api/pages').send({}).expect(401);
    await http().patch(`/api/pages/${MISSING_ID}`).send({}).expect(401);
    await http().delete(`/api/pages/${MISSING_ID}`).expect(401);
  });

  it('creates pages at the end of their siblings and builds the tree', async () => {
    const a = await create(ann, { title: 'A' });
    const b = await create(ann, { title: 'B' });
    const a1 = await create(ann, { title: 'A1', parentId: a.id });
    const a2 = await create(ann, { title: 'A2', parentId: a.id });
    const untitled = await create(ann);
    expect([a.position, b.position, untitled.position]).toEqual([0, 1, 2]);
    expect([a1.position, a2.position]).toEqual([0, 1]);
    expect(untitled.title).toBe('');

    const nodes = await tree(ann);
    expect(childIds(nodes)).toEqual(['A', 'B', '']);
    expect(childIds(nodes[0]!.children)).toEqual(['A1', 'A2']);
    expect(nodes[0]).toEqual({
      id: a.id,
      parentId: null,
      title: 'A',
      icon: null,
      position: 0,
      children: expect.any(Array) as unknown,
    });
    expect(nodes[0]!.children[0]).not.toHaveProperty('content');
  });

  it('keeps positions dense under concurrent creates', async () => {
    const parent = await create(ann, { title: 'P' });
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => create(ann, { parentId: parent.id, title: `c${i}` })),
    );
    const rows = (await db.query(
      `SELECT position FROM pages WHERE parent_id = $1 ORDER BY position`,
      [parent.id],
    )) as { position: number }[];
    expect(rows.map((r) => r.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('returns a page with content and breadcrumbs (root first)', async () => {
    const root = await create(ann, { title: 'Root' });
    const mid = await create(ann, { title: 'Mid', parentId: root.id });
    const leaf = await create(ann, { title: 'Leaf', parentId: mid.id });
    const res = await as(ann).get(`/api/pages/${leaf.id}`).expect(200);
    const page = res.body as PageDetail;
    expect(page).toMatchObject({ id: leaf.id, title: 'Leaf', parentId: mid.id, content: null });
    expect(page.breadcrumbs).toEqual([
      { id: root.id, title: 'Root', icon: null },
      { id: mid.id, title: 'Mid', icon: null },
    ]);
    expect(((await as(ann).get(`/api/pages/${root.id}`)).body as PageDetail).breadcrumbs).toEqual(
      [],
    );
  });

  describe('validation', () => {
    it('rejects malformed ids and does not capture static routes', async () => {
      await as(ann).get('/api/pages/not-a-uuid').expect(400);
      await as(ann).get('/api/pages/tree').expect(200);
      await as(ann).get('/api/pages/trash').expect(200);
      await as(ann).get('/api/pages/search?q=x').expect(200);
      await as(ann).get(`/api/pages/${MISSING_ID}`).expect(404);
    });

    it('validates create and move bodies', async () => {
      const page = await create(ann, { title: 'A' });
      await as(ann).post('/api/pages', { parentId: 'nope' }).expect(400);
      await as(ann).post('/api/pages', { title: 5 }).expect(400);
      await as(ann)
        .post('/api/pages', { title: 'x'.repeat(501) })
        .expect(400);
      await as(ann).patch(`/api/pages/${page.id}/move`, { position: 0 }).expect(400);
      await move(ann, page.id, null, -1).expect(400);
      await move(ann, page.id, null, 1.5).expect(400);
      await move(ann, page.id, 'nope', 0).expect(400);
    });

    it('validates update bodies', async () => {
      const page = await create(ann, { title: 'A' });
      const patch = (body: object) => as(ann).patch(`/api/pages/${page.id}`, body);
      await patch({ title: null }).expect(400);
      await patch({ coverUrl: 'javascript:alert(1)' }).expect(400);
      await patch({ coverUrl: 'not a url' }).expect(400);
      await patch({ content: { type: 'paragraph' } }).expect(400);
      await patch({ content: [{ content: [] }] }).expect(400);
      await patch({ content: [null] }).expect(400);
    });

    it('gives 400 for oversized content and 413 above the body limit', async () => {
      const page = await create(ann);
      const block = (size: number) => [{ type: 'paragraph', props: { pad: 'x'.repeat(size) } }];
      await as(ann)
        .patch(`/api/pages/${page.id}`, { content: block(1_100_000) })
        .expect(400);
      await as(ann)
        .patch(`/api/pages/${page.id}`, { content: block(2_200_000) })
        .expect(413);
    });

    it('gives 400 (not 500) for hostile nesting, NUL and lone surrogates', async () => {
      const page = await create(ann);
      const patch = (body: object) => as(ann).patch(`/api/pages/${page.id}`, body);
      // Built as text: the client's own JSON.stringify would overflow on this.
      const deep = `{"content":[{"type":"p","x":${'['.repeat(200_000)}${']'.repeat(200_000)}}]}`;
      await http()
        .patch(`/api/pages/${page.id}`)
        .set('Authorization', `Bearer ${ann}`)
        .set('Content-Type', 'application/json')
        .send(deep)
        .expect(400);
      await patch({ title: 'a\u0000' }).expect(400);
      await patch({ content: [{ type: 'p', content: '\u0000' }] }).expect(400);
      await patch({ content: [{ type: 'p', content: '\udc00' }] }).expect(400);
      await as(ann).post('/api/pages', { title: '\ud800' }).expect(400);
      await as(ann).get('/api/pages/search?q=a%00').expect(400);
      // Emoji (valid surrogate pairs) are fine.
      await patch({ title: '😀', content: [{ type: 'p', content: '😀' }] }).expect(200);
    });

    it('requires a non-empty search query', async () => {
      await as(ann).get('/api/pages/search').expect(400);
      await as(ann).get('/api/pages/search?q=%20%20').expect(400);
      await as(ann)
        .get(`/api/pages/search?q=${'x'.repeat(201)}`)
        .expect(400);
    });
  });

  it('updates title, icon, cover and content, and bumps updated_at', async () => {
    const page = await create(ann, { title: 'Old' });
    await db.query(`UPDATE pages SET updated_at = now() - interval '1 hour' WHERE id = $1`, [
      page.id,
    ]);
    const content = [
      {
        id: 'b1',
        type: 'paragraph',
        props: { textColor: 'default' },
        content: [{ type: 'text', text: 'Hello', styles: { bold: true } }],
        children: [],
      },
    ];
    const res = await as(ann)
      .patch(`/api/pages/${page.id}`, {
        title: 'New',
        icon: '🚀',
        coverUrl: 'http://localhost:9000/bucket/cover.png',
        content,
      })
      .expect(200);
    const updated = res.body as Page;
    expect(updated).toMatchObject({ title: 'New', icon: '🚀', coverUrl: expect.any(String) });
    expect(updated.content).toEqual(content);
    expect(Date.parse(updated.updatedAt)).toBeGreaterThan(Date.now() - 60_000);

    const cleared = await as(ann).patch(`/api/pages/${page.id}`, { icon: null }).expect(200);
    expect((cleared.body as Page).icon).toBeNull();
    expect((cleared.body as Page).title).toBe('New');

    const [row] = (await db.query(`SELECT search_text FROM pages WHERE id = $1`, [page.id])) as {
      search_text: string;
    }[];
    expect(row!.search_text).toBe('Hello');
  });

  it('clears search text with content and treats an empty PATCH on an archived page as 409', async () => {
    const page = await create(ann, { title: 'p' });
    const content = [{ type: 'paragraph', content: [{ type: 'text', text: 'zebra' }] }];
    await as(ann).patch(`/api/pages/${page.id}`, { content }).expect(200);
    expect((await as(ann).get('/api/pages/search?q=zebra')).body).toHaveLength(1);
    await as(ann).patch(`/api/pages/${page.id}`, { content: null }).expect(200);
    expect((await as(ann).get('/api/pages/search?q=zebra')).body).toHaveLength(0);

    await as(ann).post(`/api/pages/${page.id}/archive`).expect(200);
    await as(ann).patch(`/api/pages/${page.id}`, {}).expect(409);
  });

  it('keeps a consistent state when PATCH races archive', async () => {
    const page = await create(ann, { title: 'race' });
    const [patched] = await Promise.all([
      as(ann).patch(`/api/pages/${page.id}`, { title: 'edited' }),
      as(ann).post(`/api/pages/${page.id}/archive`).expect(200),
    ]);
    expect([200, 409]).toContain(patched.status);
    const after = (await as(ann).get(`/api/pages/${page.id}`).expect(200)).body as PageDetail;
    expect(after.isArchived).toBe(true);
    expect(after.title).toBe(patched.status === 200 ? 'edited' : 'race');
  });

  describe('move', () => {
    it('reorders within the same parent', async () => {
      const [a, b, c] = [
        await create(ann, { title: 'a' }),
        await create(ann, { title: 'b' }),
        await create(ann, { title: 'c' }),
      ];
      await move(ann, a!.id, null, 2).expect(200);
      expect(childIds(await tree(ann))).toEqual(['b', 'c', 'a']);
      await move(ann, a!.id, null, 0).expect(200);
      expect(childIds(await tree(ann))).toEqual(['a', 'b', 'c']);
      // No-op move keeps everything.
      await move(ann, b!.id, null, 1).expect(200);
      expect(await positions([a!.id, b!.id, c!.id])).toEqual({
        [a!.id]: [null, 0],
        [b!.id]: [null, 1],
        [c!.id]: [null, 2],
      });
    });

    it('moves across parents, clamps the position, and keeps both groups dense', async () => {
      const p = await create(ann, { title: 'P' });
      const q = await create(ann, { title: 'Q' });
      const p1 = await create(ann, { title: 'p1', parentId: p.id });
      const p2 = await create(ann, { title: 'p2', parentId: p.id });
      const p3 = await create(ann, { title: 'p3', parentId: p.id });
      const q1 = await create(ann, { title: 'q1', parentId: q.id });

      const res = await move(ann, p1.id, q.id, 999).expect(200);
      expect(res.body as PageSummary).toMatchObject({ id: p1.id, parentId: q.id, position: 1 });
      expect(await positions([p2.id, p3.id, q1.id, p1.id])).toEqual({
        [p2.id]: [p.id, 0],
        [p3.id]: [p.id, 1],
        [q1.id]: [q.id, 0],
        [p1.id]: [q.id, 1],
      });

      await move(ann, p2.id, null, 1).expect(200);
      expect(childIds(await tree(ann))).toEqual(['P', 'p2', 'Q']);
    });

    it('rejects moving a page into itself or its descendant', async () => {
      const a = await create(ann, { title: 'a' });
      const child = await create(ann, { title: 'child', parentId: a.id });
      const grandchild = await create(ann, { title: 'gc', parentId: child.id });
      await move(ann, a.id, a.id, 0).expect(400);
      await move(ann, a.id, child.id, 0).expect(400);
      await move(ann, a.id, grandchild.id, 0).expect(400);
      // Moving a grandchild up is fine.
      await move(ann, grandchild.id, a.id, 0).expect(200);
    });

    it('allows only one of two crossing concurrent moves (no cycle)', async () => {
      const a = await create(ann, { title: 'a' });
      const b = await create(ann, { title: 'b' });
      const results = await Promise.all([move(ann, a.id, b.id, 0), move(ann, b.id, a.id, 0)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      const nodes = await tree(ann);
      expect(nodes).toHaveLength(1);
      expect(nodes[0]!.children).toHaveLength(1);
    });

    it('rejects moving into an archived parent or moving an archived page', async () => {
      const a = await create(ann, { title: 'a' });
      const b = await create(ann, { title: 'b' });
      await as(ann).post(`/api/pages/${b.id}/archive`).expect(200);
      await move(ann, a.id, b.id, 0).expect(409);
      await move(ann, b.id, null, 0).expect(409);
    });
  });

  describe('archive / restore / delete', () => {
    it('archives a subtree, lists only the root in trash and renumbers siblings', async () => {
      const a = await create(ann, { title: 'a' });
      const b = await create(ann, { title: 'b' });
      const c = await create(ann, { title: 'c' });
      const b1 = await create(ann, { title: 'b1', parentId: b.id });
      await create(ann, { title: 'b1x', parentId: b1.id });

      const res = await as(ann).post(`/api/pages/${b.id}/archive`).expect(200);
      expect(res.body as PageSummary).toMatchObject({ id: b.id, isArchived: true });
      expect(childIds(await tree(ann))).toEqual(['a', 'c']);
      expect(await positions([a.id, c.id])).toEqual({ [a.id]: [null, 0], [c.id]: [null, 1] });
      expect((await trash(ann)).map((p) => p.title)).toEqual(['b']);

      const archivedCount = (await db.query(
        `SELECT COUNT(*)::int AS n FROM pages WHERE is_archived`,
      )) as { n: number }[];
      expect(archivedCount[0]!.n).toBe(3);

      // Idempotent; PATCH and create under it are refused.
      await as(ann).post(`/api/pages/${b.id}/archive`).expect(200);
      await as(ann).patch(`/api/pages/${b1.id}`, { title: 'x' }).expect(409);
      await as(ann).post('/api/pages', { parentId: b.id }).expect(409);
      // Archived pages can still be opened (trash preview).
      await as(ann).get(`/api/pages/${b1.id}`).expect(200);
    });

    it('restores the batch under a live parent at the end', async () => {
      const p = await create(ann, { title: 'P' });
      const x = await create(ann, { title: 'x', parentId: p.id });
      await create(ann, { title: 'x1', parentId: x.id });
      await create(ann, { title: 'y', parentId: p.id });
      await as(ann).post(`/api/pages/${x.id}/archive`).expect(200);
      await create(ann, { title: 'z', parentId: p.id });

      const res = await as(ann).post(`/api/pages/${x.id}/restore`).expect(200);
      expect(res.body as PageSummary).toMatchObject({
        parentId: p.id,
        position: 2,
        isArchived: false,
      });
      const nodes = await tree(ann);
      expect(childIds(nodes[0]!.children)).toEqual(['y', 'z', 'x']);
      expect(childIds(nodes[0]!.children[2]!.children)).toEqual(['x1']);
      expect(await trash(ann)).toEqual([]);
    });

    it('restores to the root when the parent is archived', async () => {
      await create(ann, { title: 'r' });
      const p = await create(ann, { title: 'P' });
      const child = await create(ann, { title: 'child', parentId: p.id });
      await as(ann).post(`/api/pages/${p.id}/archive`).expect(200);

      const res = await as(ann).post(`/api/pages/${child.id}/restore`).expect(200);
      expect(res.body as PageSummary).toMatchObject({ parentId: null, position: 1 });
      expect(childIds(await tree(ann))).toEqual(['r', 'child']);
      expect((await trash(ann)).map((t) => t.title)).toEqual(['P']);
    });

    it('keeps a child archived earlier in trash when its parent is restored', async () => {
      const p = await create(ann, { title: 'P' });
      const early = await create(ann, { title: 'early', parentId: p.id });
      await create(ann, { title: 'kept', parentId: p.id });
      await as(ann).post(`/api/pages/${early.id}/archive`).expect(200);
      await as(ann).post(`/api/pages/${p.id}/archive`).expect(200);
      expect((await trash(ann)).map((t) => t.title).sort()).toEqual(['P', 'early']);

      await as(ann).post(`/api/pages/${p.id}/restore`).expect(200);
      const nodes = await tree(ann);
      expect(childIds(nodes[0]!.children)).toEqual(['kept']);
      expect((await trash(ann)).map((t) => t.title)).toEqual(['early']);
    });

    it('deletes only archived pages, with their descendants', async () => {
      const p = await create(ann, { title: 'P' });
      const child = await create(ann, { title: 'child', parentId: p.id });
      await as(ann).delete(`/api/pages/${p.id}`).expect(409);
      await as(ann).post(`/api/pages/${p.id}/archive`).expect(200);
      await as(ann).delete(`/api/pages/${p.id}`).expect(204);
      await as(ann).get(`/api/pages/${p.id}`).expect(404);
      await as(ann).get(`/api/pages/${child.id}`).expect(404);
      await as(ann).delete(`/api/pages/${p.id}`).expect(404);
    });
  });

  describe('search', () => {
    it('matches title and body text, excludes archived pages, title first', async () => {
      const body = await create(ann, { title: 'Notes' });
      await as(ann)
        .patch(`/api/pages/${body.id}`, {
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'about Kiwi fruit' }] }],
        })
        .expect(200);
      const title = await create(ann, { title: 'kiwi list' });
      const gone = await create(ann, { title: 'kiwi old' });
      await as(ann).post(`/api/pages/${gone.id}/archive`).expect(200);

      const res = await as(ann).get('/api/pages/search?q=KIWI').expect(200);
      expect((res.body as PageSearchResult[]).map((r) => r.id)).toEqual([title.id, body.id]);
    });

    it('treats % and _ literally and returns at most 20 results', async () => {
      await create(ann, { title: '100% done' });
      await create(ann, { title: '100 done' });
      await create(ann, { title: 'a_b' });
      await create(ann, { title: 'axb' });
      const pct = await as(ann)
        .get(`/api/pages/search?q=${encodeURIComponent('100%')}`)
        .expect(200);
      expect((pct.body as PageSearchResult[]).map((r) => r.title)).toEqual(['100% done']);
      const und = await as(ann).get('/api/pages/search?q=a_b').expect(200);
      expect((und.body as PageSearchResult[]).map((r) => r.title)).toEqual(['a_b']);

      for (let i = 0; i < 25; i++) await create(ann, { title: `many ${i}` });
      const many = await as(ann).get('/api/pages/search?q=many').expect(200);
      expect(many.body as unknown[]).toHaveLength(20);
    });
  });

  it('does not let another user read or change my pages (404 everywhere)', async () => {
    const mine = await create(ann, { title: 'secret' });
    const archivedMine = await create(ann, { title: 'archived secret' });
    await as(ann).post(`/api/pages/${archivedMine.id}/archive`).expect(200);
    const bobs = await create(bob, { title: 'bob page' });
    const id = mine.id;

    await as(bob).get(`/api/pages/${id}`).expect(404);
    await as(bob).patch(`/api/pages/${id}`, { title: 'pwned' }).expect(404);
    await move(bob, id, null, 0).expect(404);
    await as(bob).post(`/api/pages/${id}/archive`).expect(404);
    await as(bob).post(`/api/pages/${archivedMine.id}/restore`).expect(404);
    await as(bob).delete(`/api/pages/${archivedMine.id}`).expect(404);
    // Bob cannot attach pages to mine or move his pages under mine.
    await as(bob).post('/api/pages', { parentId: id }).expect(404);
    await move(bob, bobs.id, id, 0).expect(404);
    // And I cannot move mine under his.
    await move(ann, id, bobs.id, 0).expect(404);

    expect(childIds(await tree(bob))).toEqual(['bob page']);
    expect(await trash(bob)).toEqual([]);
    const found = await as(bob).get('/api/pages/search?q=secret').expect(200);
    expect(found.body).toEqual([]);

    // Nothing changed on my side.
    const still = (await as(ann).get(`/api/pages/${id}`).expect(200)).body as PageDetail;
    expect(still).toMatchObject({ title: 'secret', parentId: null, isArchived: false });
    await as(ann).get(`/api/pages/${archivedMine.id}`).expect(200);
  });
});
