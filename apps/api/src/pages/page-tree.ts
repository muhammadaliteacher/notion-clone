import type { PageTreeNode } from '@notion/shared';

export type PageTreeRow = Omit<PageTreeNode, 'children'>;

const byPosition = (a: PageTreeRow, b: PageTreeRow): number =>
  a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Builds the nested tree in O(n log n). A row whose parent is not in the list
 * (should not happen for live pages) is shown at the root so it never disappears.
 */
export function buildTree(rows: readonly PageTreeRow[]): PageTreeNode[] {
  const nodes = new Map<string, PageTreeNode>();
  for (const row of [...rows].sort(byPosition)) nodes.set(row.id, { ...row, children: [] });

  const roots: PageTreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId === null ? undefined : nodes.get(node.parentId);
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}
