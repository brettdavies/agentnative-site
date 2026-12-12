// The one parse for JSON a fetched response carries.

// With the `u` flag a surrogate pair is one code point, so this matches an
// unpaired surrogate only.
const UNPAIRED_SURROGATE = /\p{Surrogate}/u;

/**
 * `JSON.parse` that also throws a `SyntaxError` when a string or an object key
 * holds an unpaired surrogate. I-JSON (RFC 7493 §2.1) excludes one, and strict
 * JSON parsers refuse a document that carries it.
 */
export function parseStrictJson(text: string): unknown {
  const parsed: unknown = JSON.parse(text);
  // An explicit stack, because `JSON.parse` reads nesting deeper than recursion can follow.
  const unread: unknown[] = [parsed];
  while (unread.length > 0) {
    const value = unread.pop();
    if (typeof value === 'string') {
      if (UNPAIRED_SURROGATE.test(value)) throw new SyntaxError('JSON holds an unpaired surrogate');
    } else if (Array.isArray(value)) {
      for (const item of value) unread.push(item);
    } else if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) unread.push(key, item);
    }
  }
  return parsed;
}
