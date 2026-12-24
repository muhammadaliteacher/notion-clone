import { PAGE_CONTENT_MAX_BYTES } from '@notion/shared';
import { containsPattern, escapeLike } from './like-escape.js';
import { buildTree } from './page-tree.js';
import { extractPlainText } from './plain-text.js';
import { insertAt } from './positions.js';
import { blockNoteContentError } from './validators/is-block-note-content.js';

const row = (id: string, parentId: string | null, position: number) => ({
  id,
  parentId,
  title: id,
  icon: null,
  position,
});

describe('buildTree', () => {
  it('nests children and orders them by position', () => {
    const tree = buildTree([
      row('b', null, 1),
      row('a', null, 0),
      row('c2', 'a', 1),
      row('c1', 'a', 0),
    ]);
    expect(tree.map((n) => n.id)).toEqual(['a', 'b']);
    expect(tree[0]!.children.map((n) => n.id)).toEqual(['c1', 'c2']);
    expect(tree[1]!.children).toEqual([]);
  });

  it('puts a node with a missing parent at the root', () => {
    expect(buildTree([row('x', 'missing', 0)]).map((n) => n.id)).toEqual(['x']);
  });
});

describe('insertAt', () => {
  const siblings = ['a', 'b', 'c'];
  it.each([
    [0, ['x', 'a', 'b', 'c'], 0],
    [2, ['a', 'b', 'x', 'c'], 2],
    [3, ['a', 'b', 'c', 'x'], 3],
    [999, ['a', 'b', 'c', 'x'], 3],
    [-5, ['x', 'a', 'b', 'c'], 0],
  ])('position %i', (position, ids, index) => {
    expect(insertAt(siblings, 'x', position)).toEqual({ ids, index });
  });

  it('does not mutate the input', () => {
    insertAt(siblings, 'x', 1);
    expect(siblings).toEqual(['a', 'b', 'c']);
  });
});

describe('escapeLike', () => {
  it('escapes %, _ and backslash', () => {
    expect(escapeLike('50%_a\\b')).toBe('50\\%\\_a\\\\b');
    expect(containsPattern('a%')).toBe('%a\\%%');
  });
});

describe('extractPlainText', () => {
  it('joins styled text, links, tables and nested children', () => {
    const blocks = [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Hel', styles: {} },
          { type: 'text', text: 'lo', styles: { bold: true } },
          { type: 'link', href: 'https://x.dev', content: [{ type: 'text', text: ' world' }] },
        ],
        children: [{ type: 'paragraph', content: [{ type: 'text', text: 'child' }], children: [] }],
      },
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [
            {
              cells: [[{ type: 'text', text: 'a1' }], { content: [{ type: 'text', text: 'b1' }] }],
            },
          ],
        },
      },
      { type: 'image', props: { url: 'x' } },
    ];
    expect(extractPlainText(blocks)).toBe('Hello world\nchild\na1 b1');
  });

  it('ignores junk input', () => {
    expect(extractPlainText(null)).toBe('');
    expect(extractPlainText([null, 1, 'x', { content: 5 }, { content: [null, { text: 3 }] }])).toBe(
      '',
    );
  });

  it('handles very deep nesting without recursion', () => {
    let block: Record<string, unknown> = { type: 'p', content: [{ type: 'text', text: 'deep' }] };
    for (let i = 0; i < 20_000; i++) block = { type: 'p', children: [block] };
    expect(extractPlainText([block])).toBe('deep');
  });
});

describe('blockNoteContentError', () => {
  it('accepts an array of typed blocks', () => {
    expect(blockNoteContentError([])).toBeNull();
    expect(blockNoteContentError([{ type: 'paragraph', content: [] }])).toBeNull();
  });

  it.each([
    ['not an array', { type: 'paragraph' }],
    ['a null block', [null]],
    ['an array block', [[]]],
    ['a block without type', [{ content: [] }]],
    ['a non-string type', [{ type: 1 }]],
  ])('rejects %s', (_label, value) => {
    expect(blockNoteContentError(value)).not.toBeNull();
  });

  it('rejects content over the size limit', () => {
    const big = [{ type: 'paragraph', text: 'x'.repeat(PAGE_CONTENT_MAX_BYTES) }];
    expect(blockNoteContentError(big)).toMatch(/bytes/);
  });
});
