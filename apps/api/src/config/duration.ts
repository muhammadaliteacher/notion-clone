export const DURATION_PATTERN = /^\d+[smhd]$/;

const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400 } as const;

/** Parses a duration such as `15m` or `7d` into seconds. */
export function parseDurationSeconds(value: string): number {
  if (!DURATION_PATTERN.test(value)) throw new Error(`Invalid duration format`);
  const unit = value.slice(-1) as keyof typeof UNIT_SECONDS;
  return Number(value.slice(0, -1)) * UNIT_SECONDS[unit];
}
