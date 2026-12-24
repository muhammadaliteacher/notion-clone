import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AuthResponse, PublicUser } from '@notion/shared';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { createTestApp, ORIGIN, refreshCookie } from './app.js';

const user = { email: 'Ann@Example.com', password: 'correct-horse', name: 'Ann' };

describe('Auth (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());

  /** Moves the rotation time of a token into the past, out of the grace window. */
  const ageRotation = (seconds: number) =>
    db.query(
      `UPDATE refresh_tokens SET revoked_at = revoked_at - make_interval(secs => $1)
       WHERE revoked_reason = 'rotated'`,
      [seconds],
    );

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('register -> login -> me -> refresh -> logout', async () => {
    const registered = await http()
      .post('/api/auth/register')
      .set('Origin', ORIGIN)
      .send(user)
      .expect(201);
    const regBody = registered.body as AuthResponse;
    expect(regBody.user).toMatchObject({ email: 'ann@example.com', name: 'Ann' });
    expect(regBody.user).not.toHaveProperty('passwordHash');
    expect(registered.headers['cache-control']).toBe('no-store');
    const setCookie = String(registered.headers['set-cookie']);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Strict/);
    expect(setCookie).toMatch(/Path=\/api\/auth/);

    const login = await http()
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'ann@EXAMPLE.com', password: user.password })
      .expect(200);
    const { accessToken } = login.body as AuthResponse;
    const cookie1 = refreshCookie(login);
    expect(cookie1).toBeTruthy();

    const me = await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect((me.body as PublicUser).email).toBe('ann@example.com');

    const refreshed = await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${cookie1}`)
      .expect(200);
    const cookie2 = refreshCookie(refreshed);
    expect(cookie2).toBeTruthy();
    expect(cookie2).not.toBe(cookie1);
    await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${(refreshed.body as AuthResponse).accessToken}`)
      .expect(200);

    const logout = await http()
      .post('/api/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${cookie2}`)
      .expect(204);
    expect(refreshCookie(logout)).toBe('');

    await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${cookie2}`)
      .expect(401);
  });

  it('returns 409 for a duplicate email (case-insensitive)', async () => {
    await http()
      .post('/api/auth/register')
      .set('Origin', ORIGIN)
      .send({ ...user, email: 'ANN@example.com' })
      .expect(409);
  });

  it('returns 401 for a wrong password and for an unknown email, with the same message', async () => {
    const wrong = await http()
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: user.email, password: 'wrong-password' })
      .expect(401);
    const unknown = await http()
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'nobody@example.com', password: 'wrong-password' })
      .expect(401);
    expect((wrong.body as { message: string }).message).toBe(
      (unknown.body as { message: string }).message,
    );
  });

  it('validates the register body', async () => {
    const post = (body: object) =>
      http().post('/api/auth/register').set('Origin', ORIGIN).send(body);
    await post({ ...user, email: 'new@example.com', password: 'short' }).expect(400);
    await post({ ...user, email: 'not-an-email' }).expect(400);
    await post({ ...user, email: 'new@example.com', name: '   ' }).expect(400);
  });

  it('rejects auth calls from another origin or without Origin', async () => {
    await http()
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send(user)
      .expect(403);
    await http().post('/api/auth/refresh').expect(403);
  });

  it('requires a valid access token for /me', async () => {
    await http().get('/api/auth/me').expect(401);
    await http().get('/api/auth/me').set('Authorization', 'Bearer not-a-jwt').expect(401);
  });

  it('detects refresh token reuse and ends the whole session', async () => {
    const login = await http().post('/api/auth/login').set('Origin', ORIGIN).send(user).expect(200);
    const old = refreshCookie(login);
    const rotated = await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${old}`)
      .expect(200);
    const current = refreshCookie(rotated);

    // Inside the grace window a replay is a race: 401 refresh_race, cookie kept, session alive.
    const race = await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${old}`)
      .expect(401);
    expect((race.body as { code: string }).code).toBe('refresh_race');
    expect(refreshCookie(race)).toBeUndefined();

    // Outside the grace window it is reuse: the cookie is cleared and the newest token dies too.
    await ageRotation(60);
    const reuse = await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${old}`)
      .expect(401);
    expect((reuse.body as { code: string }).code).toBe('refresh_invalid');
    expect(refreshCookie(reuse)).toBe('');

    await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${current}`)
      .expect(401);
  });

  it('lets exactly one of two concurrent refreshes with the same token succeed', async () => {
    const login = await http().post('/api/auth/login').set('Origin', ORIGIN).send(user).expect(200);
    const cookie = refreshCookie(login);
    const send = () =>
      http()
        .post('/api/auth/refresh')
        .set('Origin', ORIGIN)
        .set('Cookie', `refresh_token=${cookie}`);
    const results = await Promise.all([send(), send()]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 401]);
    const loser = results.find((r) => r.status === 401);
    expect((loser?.body as { code: string }).code).toBe('refresh_race');
  });

  it('ends the session when a stolen token was rotated first and the victim retries (race twice)', async () => {
    const login = await http().post('/api/auth/login').set('Origin', ORIGIN).send(user).expect(200);
    const stolen = refreshCookie(login);
    // The attacker refreshes first and holds the newest token.
    const attacker = await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${stolen}`)
      .expect(200);
    const attackerToken = refreshCookie(attacker);
    // The victim still has the old cookie: first try is a race, the client's retry is reuse.
    const refreshWithStolen = () =>
      http()
        .post('/api/auth/refresh')
        .set('Origin', ORIGIN)
        .set('Cookie', `refresh_token=${stolen}`);
    expect(((await refreshWithStolen().expect(401)).body as { code: string }).code).toBe(
      'refresh_race',
    );
    await refreshWithStolen().expect(401);
    await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${attackerToken}`)
      .expect(401);
  });

  it('logout with an older rotated cookie still ends the whole session', async () => {
    const login = await http().post('/api/auth/login').set('Origin', ORIGIN).send(user).expect(200);
    const old = refreshCookie(login);
    const rotated = await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${old}`)
      .expect(200);
    await http()
      .post('/api/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${old}`)
      .expect(204);
    await http()
      .post('/api/auth/refresh')
      .set('Origin', ORIGIN)
      .set('Cookie', `refresh_token=${refreshCookie(rotated)}`)
      .expect(401);
  });

  it('answers 401 (not 500) for non-string or query-string credentials', async () => {
    const login = (body: object, query = '') =>
      http().post(`/api/auth/login${query}`).set('Origin', ORIGIN).send(body);
    await login({ email: 123, password: 'x' }).expect(401);
    await login({ email: ['a@b.c'], password: { x: 1 } }).expect(401);
    await login({}, `?email=${encodeURIComponent(user.email)}&password=${user.password}`).expect(
      401,
    );
  });

  it('rejects access tokens with a wrong secret, wrong audience or alg none', async () => {
    const sub = ((await db.query(`SELECT id FROM users LIMIT 1`)) as [{ id: string }])[0].id;
    const payload = { sub, sid: '00000000-0000-0000-0000-000000000000' };
    const wrongSecret = await new JwtService().signAsync(payload, {
      secret: 'x'.repeat(32),
      issuer: 'notion-api',
      audience: 'notion-web',
    });
    const wrongAudience = await app.get(JwtService).signAsync(payload, { audience: 'other' });
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const algNone = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...payload, iss: 'notion-api', aud: 'notion-web', exp: Math.floor(Date.now() / 1000) + 600 })}.`;
    for (const token of [wrongSecret, wrongAudience, algNone]) {
      await http().get('/api/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    }
  });

  it('ignores unknown register fields (whitelist)', async () => {
    const res = await http()
      .post('/api/auth/register')
      .set('Origin', ORIGIN)
      .send({
        email: 'extra@example.com',
        password: 'password123',
        name: 'Extra',
        avatarUrl: 'x',
        id: 'y',
      })
      .expect(201);
    expect((res.body as AuthResponse).user.avatarUrl).toBeNull();
    expect((res.body as AuthResponse).user.id).not.toBe('y');
  });

  it('logout without a cookie still answers 204', async () => {
    await http().post('/api/auth/logout').set('Origin', ORIGIN).expect(204);
  });
});
