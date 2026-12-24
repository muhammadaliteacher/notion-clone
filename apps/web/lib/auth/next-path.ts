// Control characters (tab and newline are stripped by URL parsing) and backslashes
// (treated as `/`) can turn a "relative" path into `//host`.
const UNSAFE_CHARS = /[\u0000-\u001f\u007f\\]/;

/**
 * Returns a same-origin path (pathname + search + hash) for a post-login redirect,
 * or `/` for anything that could leave the app.
 */
export function safeNextPath(raw: string | null | undefined, origin: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || UNSAFE_CHARS.test(raw)) return '/';
  try {
    const url = new URL(raw, origin);
    if (url.origin !== origin) return '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
}

export function nextPathFromLocation(): string {
  const raw = new URLSearchParams(window.location.search).get('next');
  return safeNextPath(raw, window.location.origin);
}
