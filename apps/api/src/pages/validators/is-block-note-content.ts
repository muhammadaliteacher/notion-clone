import { PAGE_CONTENT_MAX_BLOCKS, PAGE_CONTENT_MAX_BYTES } from '@notion/shared';
import { registerDecorator, type ValidationOptions } from 'class-validator';

/** Why `value` is not acceptable page content, or null when it is. */
export function blockNoteContentError(value: unknown): string | null {
  if (!Array.isArray(value)) return 'must be an array of blocks';
  if (value.length > PAGE_CONTENT_MAX_BLOCKS) {
    return `must contain at most ${PAGE_CONTENT_MAX_BLOCKS} top-level blocks`;
  }
  for (const block of value) {
    if (typeof block !== 'object' || block === null || Array.isArray(block)) {
      return 'every block must be an object';
    }
    if (typeof (block as { type?: unknown }).type !== 'string') {
      return 'every block must have a string type';
    }
  }
  let json: string;
  try {
    json = JSON.stringify(value);
  } catch {
    return 'must be serializable JSON';
  }
  if (Buffer.byteLength(json, 'utf8') > PAGE_CONTENT_MAX_BYTES) {
    return `must be at most ${PAGE_CONTENT_MAX_BYTES} bytes as JSON`;
  }
  return null;
}

/** BlockNote document: an array of `{ type: string, ... }` blocks, size-limited. */
export function IsBlockNoteContent(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'isBlockNoteContent',
      target: target.constructor,
      propertyName: String(propertyName),
      options,
      validator: {
        validate: (value: unknown) => blockNoteContentError(value) === null,
        defaultMessage: (args) =>
          `${args?.property ?? 'content'} ${blockNoteContentError(args?.value) ?? 'is invalid'}`,
      },
    });
  };
}
