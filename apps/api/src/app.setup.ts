import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { jsonBodyGuard } from './common/json-body-guard.js';
import type { EnvironmentVariables } from './config/env.validation.js';

/** Shared by main.ts and the e2e tests so both run the same pipeline. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);

  // Behind a reverse proxy in production: needed for the real client IP (rate limiting).
  if (config.get('NODE_ENV', { infer: true }) === 'production') app.set('trust proxy', 1);

  app.setGlobalPrefix('api');
  app.enableCors({ origin: config.get('WEB_ORIGIN', { infer: true }), credentials: true });
  // Above PAGE_CONTENT_MAX_BYTES, so oversized content gets a clear 400 rather than a 413.
  // Registered before init, so Nest skips its default 100kb JSON parser.
  app.useBodyParser('json', { limit: '2mb' });
  // Depth and NUL/surrogate check before class-transformer (stack overflow) and Postgres (500).
  app.use(jsonBodyGuard);
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
}
