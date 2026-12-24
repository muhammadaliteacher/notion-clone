import { normalizeEmail } from './user.entity.js';

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Foo.Bar@Example.COM ')).toBe('foo.bar@example.com');
  });

  it('keeps an already normalized email unchanged', () => {
    expect(normalizeEmail('a@x.io')).toBe('a@x.io');
  });
});
