import type { NextFunction, Request, Response } from 'express';

/** Deeper JSON bodies are rejected; class-transformer recurses and would overflow the stack. */
export const JSON_BODY_MAX_DEPTH = 100;

// NUL is rejected by PostgreSQL in text and jsonb; so are lone UTF-16 surrogates in jsonb.
const INVALID_TEXT = /\0|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** True when the string can be stored in PostgreSQL text/jsonb. */
export function isStorableText(value: string): boolean {
  return !INVALID_TEXT.test(value);
}

/**
 * Why a parsed JSON value is refused, or null. Iterative, so hostile nesting cannot
 * overflow the stack here; checks depth and every string (keys included).
 */
export function jsonBodyError(body: unknown, maxDepth = JSON_BODY_MAX_DEPTH): string | null {
  const stack: [unknown, number][] = [[body, 0]];
  while (stack.length > 0) {
    const [value, depth] = stack.pop()!;
    if (typeof value === 'string') {
      if (!isStorableText(value)) return 'Request body contains invalid characters';
      continue;
    }
    if (typeof value !== 'object' || value === null) continue;
    if (depth >= maxDepth) return 'Request body is nested too deeply';
    if (Array.isArray(value)) {
      for (const item of value) stack.push([item, depth + 1]);
    } else {
      for (const [key, item] of Object.entries(value)) {
        if (!isStorableText(key)) return 'Request body contains invalid characters';
        stack.push([item, depth + 1]);
      }
    }
  }
  return null;
}

/** Runs right after the JSON parser, before Nest pipes see the body. */
export function jsonBodyGuard(req: Request, res: Response, next: NextFunction): void {
  const error = jsonBodyError(req.body);
  if (error === null) return next();
  res.status(400).json({ statusCode: 400, message: error, error: 'Bad Request' });
}
