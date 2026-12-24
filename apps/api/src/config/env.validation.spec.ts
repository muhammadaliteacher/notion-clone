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

  it('rejects a non-boolean MINIO_USE_SSL', () => {
    expect(() => validateEnv({ ...valid, MINIO_USE_SSL: 'yes' })).toThrow('MINIO_USE_SSL');
  });
});
