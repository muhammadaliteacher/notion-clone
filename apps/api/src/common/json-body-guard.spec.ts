import { isStorableText, jsonBodyError } from './json-body-guard.js';

const nested = (depth: number): unknown => {
  let value: unknown = 'leaf';
  for (let i = 0; i < depth; i++) value = i % 2 ? { x: value } : [value];
  return value;
};

describe('jsonBodyError', () => {
  it('accepts normal bodies', () => {
    expect(jsonBodyError({ title: 'Hi 🚀', content: [{ type: 'p', children: [] }] })).toBeNull();
    expect(jsonBodyError(undefined)).toBeNull();
    expect(jsonBodyError(nested(100))).toBeNull();
  });

  it('rejects nesting at the limit without recursing', () => {
    expect(jsonBodyError(nested(101))).toMatch(/nested/);
    expect(jsonBodyError(nested(200_000))).toMatch(/nested/);
  });

  it('rejects NUL and lone surrogates in values and keys', () => {
    expect(jsonBodyError({ title: 'a\u0000' })).toMatch(/invalid/);
    expect(jsonBodyError({ content: [{ type: 'p', text: '\udc00' }] })).toMatch(/invalid/);
    expect(jsonBodyError({ 'k\u0000': 1 })).toMatch(/invalid/);
  });
});

describe('isStorableText', () => {
  it.each([
    ['plain', true],
    ['emoji 😀', true],
    ['\ud83d', false],
    ['\ude00x', false],
    ['a\u0000b', false],
  ])('%j -> %s', (value, ok) => {
    expect(isStorableText(value)).toBe(ok);
  });
});
