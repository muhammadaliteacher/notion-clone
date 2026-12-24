import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

// Own file = own module graph. Nothing may import ./app.js (and so AppModule) statically:
// ConfigModule reads THROTTLE_ENABLED when AppModule is first evaluated, after the stub below.
const ORIGIN = 'http://localhost:3000';

describe('Auth rate limiting (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(() => {
    vi.stubEnv('THROTTLE_ENABLED', 'true');
  });

  // A fresh app per test = fresh in-memory throttler counters.
  beforeEach(async () => {
    const { createTestApp } = await import('./app.js');
    ({ app } = await createTestApp());
  });

  afterEach(async () => {
    await app.close();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('allows 5 login attempts per minute for one IP and email, then 429', async () => {
    const attempt = (email: string) =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Origin', ORIGIN)
        .send({ email, password: 'wrong-password' });
    for (let i = 0; i < 5; i++) await attempt('victim@example.com').expect(401);
    await attempt('victim@example.com').expect(429);
    // Another email from the same IP has its own budget.
    await attempt('other@example.com').expect(401);
  });

  it('caps login attempts per IP at 20 per minute across different emails', async () => {
    const attempt = (i: number) =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Origin', ORIGIN)
        .send({ email: `spray${i}@example.com`, password: 'wrong-password' });
    for (let i = 0; i < 20; i++) await attempt(i).expect(401);
    await attempt(20).expect(429);
  });
});
