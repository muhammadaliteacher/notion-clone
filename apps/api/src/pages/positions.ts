/**
 * Places `id` at `position` in `siblings` (which must not contain `id`).
 * `position` is the final index; it is clamped to [0, siblings.length].
 */
export function insertAt(
  siblings: readonly string[],
  id: string,
  position: number,
): { ids: string[]; index: number } {
  const index = Math.max(0, Math.min(Math.trunc(position), siblings.length));
  const ids = [...siblings];
  ids.splice(index, 0, id);
  return { ids, index };
}
