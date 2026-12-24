/** Escapes LIKE/ILIKE wildcards so user input matches literally (use with `ESCAPE '\'`). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** `%value%` for a "contains" ILIKE match. */
export function containsPattern(value: string): string {
  return `%${escapeLike(value)}%`;
}
