import { parseDurationSeconds } from './duration.js';

describe('parseDurationSeconds', () => {
  it('parses every unit', () => {
    expect(parseDurationSeconds('30s')).toBe(30);
    expect(parseDurationSeconds('15m')).toBe(900);
    expect(parseDurationSeconds('2h')).toBe(7200);
    expect(parseDurationSeconds('7d')).toBe(604800);
  });

  it('rejects other formats', () => {
    expect(() => parseDurationSeconds('15')).toThrow();
    expect(() => parseDurationSeconds('1w')).toThrow();
    expect(() => parseDurationSeconds('m')).toThrow();
  });
});
