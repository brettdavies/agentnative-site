// Required-field checks shared by the handlers that validate a document
// against field lists the build reads from a vendored JSON Schema.

import { isJsonObject, type JsonObject } from '../discovery-documents';

type JsonType = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'null';

/** One required field and the JSON types the schema allows it. */
export interface FieldRule {
  field: string;
  type: JsonType[];
}

export function hasType(value: unknown, type: JsonType): boolean {
  switch (type) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'object':
      return isJsonObject(value);
    case 'array':
      return Array.isArray(value);
    case 'null':
      return value === null;
  }
}

/** Whether `value` has one of the JSON types `rule` allows. */
export function fitsRule(value: unknown, rule: FieldRule): boolean {
  return rule.type.some((type) => hasType(value, type));
}

/** What `value` lacks against `rules`, each problem prefixed with where it sits. */
export function fieldProblems(value: JsonObject, rules: readonly FieldRule[], at: string): string[] {
  const missing = rules.filter((rule) => !(rule.field in value)).map((rule) => rule.field);
  const mistyped = rules
    .filter((rule) => rule.field in value && !fitsRule(value[rule.field], rule))
    .map((rule) => `${at}${rule.field} is not ${rule.type.join(' or ')}`);
  const lead = `${at}missing required field${missing.length === 1 ? '' : 's'} `;
  return [...(missing.length > 0 ? [`${lead}${missing.join(', ')}`] : []), ...mistyped];
}
