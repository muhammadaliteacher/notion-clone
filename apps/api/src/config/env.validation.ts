import 'reflect-metadata';
import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';
import { DURATION_PATTERN } from './duration.js';

export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: string = 'development';

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 4000;

  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true })
  WEB_ORIGIN!: string;

  @Matches(/^postgres(ql)?:\/\/.+/, { message: 'DATABASE_URL must be a postgres:// URL' })
  DATABASE_URL!: string;

  @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @MinLength(32)
  JWT_REFRESH_SECRET!: string;

  @Matches(DURATION_PATTERN, { message: 'JWT_ACCESS_TTL must look like 15m (units s, m, h, d)' })
  JWT_ACCESS_TTL: string = '15m';

  @Matches(DURATION_PATTERN, { message: 'JWT_REFRESH_TTL must look like 7d (units s, m, h, d)' })
  JWT_REFRESH_TTL: string = '7d';

  // Rate limiting of the auth routes; switched off only by the e2e tests.
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj.THROTTLE_ENABLED;
    if (raw === undefined || raw === 'true') return true;
    return raw === 'false' ? false : raw;
  })
  @IsBoolean()
  THROTTLE_ENABLED: boolean = true;

  @IsString()
  @IsNotEmpty()
  MINIO_ENDPOINT!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  MINIO_PORT!: number;

  // Implicit conversion would turn the string "false" into true.
  @Transform(({ obj }: { obj: Record<string, unknown> }) => {
    const raw = obj.MINIO_USE_SSL;
    if (raw === undefined || raw === 'false') return false;
    return raw === 'true' ? true : raw;
  })
  @IsBoolean()
  MINIO_USE_SSL: boolean = false;

  @IsString()
  @IsNotEmpty()
  MINIO_ACCESS_KEY!: string;

  @IsString()
  @IsNotEmpty()
  MINIO_SECRET_KEY!: string;

  @IsString()
  @IsNotEmpty()
  MINIO_BUCKET!: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  const messages = errors.map((e) => Object.values(e.constraints ?? {}).join(', '));
  if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    messages.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
  }
  if (messages.length > 0) {
    // Only names and rules are reported, never values: they may be secrets.
    const details = messages.map((m) => `  - ${m}`).join('\n');
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  return env;
}
