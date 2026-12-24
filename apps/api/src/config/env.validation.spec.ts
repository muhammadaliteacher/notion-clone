import { validateEnv } from './env.validation.js';

const valid = {
  WEB_ORIGIN: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  MINIO_ENDPOINT: 'localhost',
  MINIO_PORT: '9000',
  MINIO_USE_SSL: 'false',
  MINIO_ACCESS_KEY: 'key',
  MINIO_SECRET_KEY: 'secret',
  MINIO_BUCKET: 'bucket',
};

describe('validateEnv', () => {
  it('converts types and applies defaults', () => {
    const env = validateEnv(valid);
    expect(env.PORT).toBe(4000);
    expect(env.MINIO_PORT).toBe(9000);
    expect(env.MINIO_USE_SSL).toBe(false);
  });

  it('throws when a required variable is missing', () => {
    expect(() => validateEnv({ ...valid, DATABASE_URL: undefined })).toThrow('DATABASE_URL');
  });

  it('rejects a short JWT secret without printing it', () => {
    expect(() => validateEnv({ ...valid, JWT_ACCESS_SECRET: 'short-value' })).toThrow(
      /^(?![\s\S]*short-value)[\s\S]*JWT_ACCESS_SECRET/,
    );
  });

  it('rejects identical access and refresh secrets', () => {
    expect(() => validateEnv({ ...valid, JWT_REFRESH_SECRET: valid.JWT_ACCESS_SECRET })).toThrow(
      'must be different',
    );
  });

  it('rejects a bad token TTL format', () => {
    expect(() => validateEnv({ ...valid, JWT_ACCESS_TTL: '15 minutes' })).toThrow('JWT_ACCESS_TTL');
  });

  it('enables throttling unless THROTTLE_ENABLED is "false"', () => {
    expect(validateEnv(valid).THROTTLE_ENABLED).toBe(true);
    expect(validateEnv({ ...valid, THROTTLE_ENABLED: 'false' }).THROTTLE_ENABLED).toBe(false);
  });

  it('rejects a non-boolean MINIO_USE_SSL', () => {
    expect(() => validateEnv({ ...valid, MINIO_USE_SSL: 'yes' })).toThrow('MINIO_USE_SSL');
  });
});
