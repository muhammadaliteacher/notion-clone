type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Text of inline content: styled text, links (`content` is nested inline) and unknown shapes. */
function inlineText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  let out = '';
  for (const item of content) {
    if (!isObject(item)) continue;
    if (typeof item.text === 'string') out += item.text;
    else if (Array.isArray(item.content)) out += inlineText(item.content);
  }
  return out;
}

/** Table content: `{ type: 'tableContent', rows: [{ cells: [inline[] | { content }] }] }`. */
function tableText(content: Json): string[] {
  const lines: string[] = [];
  const rows = Array.isArray(content.rows) ? content.rows : [];
  for (const row of rows) {
    if (!isObject(row) || !Array.isArray(row.cells)) continue;
    const cells = row.cells.map((cell) => inlineText(isObject(cell) ? cell.content : cell));
    const line = cells.filter(Boolean).join(' ');
    if (line) lines.push(line);
  }
  return lines;
}

/**
 * Plain text of a BlockNote document for search: one line per block (children included).
 * Iterative, so deeply nested input cannot overflow the stack. Unknown shapes are ignored.
 */
export function extractPlainText(blocks: unknown): string {
  if (!Array.isArray(blocks)) return '';
  const lines: string[] = [];
  const stack: unknown[] = [...blocks].reverse();
  while (stack.length > 0) {
    const block = stack.pop();
    if (!isObject(block)) continue;
    const { content, children } = block;
    if (isObject(content)) lines.push(...tableText(content));
    else {
      const text = inlineText(content);
      if (text) lines.push(text);
    }
    if (Array.isArray(children))
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }
  return lines.join('\n');
}
