// Caps on what a row's evidence takes from the audited site. A document
// within the read cap can hold tens of thousands of list items, and the
// row's evidence is stored and served on every surface.

export const EVIDENCE_LIST_LIMIT = 5;
const EVIDENCE_VALUE_LENGTH = 200;

/** The first few of `items`, then a count of the rest. */
export function firstFew(items: readonly string[]): string[] {
  if (items.length <= EVIDENCE_LIST_LIMIT) return [...items];
  const rest = items.length - EVIDENCE_LIST_LIMIT;
  return [...items.slice(0, EVIDENCE_LIST_LIMIT), `and ${rest} more`];
}

/** A value the audited site chose, of whatever JSON type, as text cut to a fixed length. */
export function cutValue(value: unknown): string {
  const text = String(value);
  return text.length > EVIDENCE_VALUE_LENGTH ? `${text.slice(0, EVIDENCE_VALUE_LENGTH)}...` : text;
}
