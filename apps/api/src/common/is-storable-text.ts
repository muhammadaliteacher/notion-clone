import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isStorableText } from './json-body-guard.js';

/** String without NUL or lone surrogates (PostgreSQL rejects both). For query params. */
export function IsStorableText(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'isStorableText',
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message: '$property contains invalid characters', ...options },
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isStorableText(value),
      },
    });
  };
}
