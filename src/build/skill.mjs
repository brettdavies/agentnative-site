// Skill record emitter. /skill.json is the one record every surface projects
// from: the package builder (skill-package.mjs) supplies the version, archive,
// and per-file digests, and src/data/skill/skill.json supplies the stable
// fields (identity, license, destinations).
//
//   - The stable source carries no version, source, install, update, or
//     anc_min_version. Each of those has one home, so the source cannot
//     disagree with the package.
//   - dist/skill.json is byte-stable across runs: keys sorted at every level,
//     two-space indent, trailing newline. It keeps every schema_version 1 key
//     and JSON type and only adds keys, because downstream parsers read it.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'js-yaml';
import {
  SKILL_ARCHIVE_MEDIA_TYPE,
  SKILL_HOSTED_INSTALL_MIN_ANC,
  SKILL_NAME,
  skillArchivePath,
} from '../shared/skill-package-routes';
import { escapeNonAscii } from './util.mjs';

/**
 * @typedef {object} SkillRecord
 * @property {string} name
 * @property {string} version
 * @property {string} description
 * @property {{ type: string, url: string, digest: string, size: number, media_type: string,
 *   files: Array<{ digest: string, path: string, size: number }> }} source
 * @property {Record<string, string>} install
 * @property {string} update
 * @property {string} anc_min_version
 * @property {string} uninstall
 * @property {Record<string, string>} destinations
 */

const REQUIRED_STABLE_KEYS = [
  'schema_version',
  'type',
  'name',
  'description',
  'principles_url',
  'license',
  'destinations',
  'uninstall',
  'skill_page_html',
];
const BUILD_OWNED_KEYS = ['version', 'source', 'install', 'update', 'anc_min_version'];
const DESTINATION_SUFFIX = `/${SKILL_NAME}`;

/**
 * Read and validate src/data/skill/skill.json. Fail fast on a missing or
 * malformed field: this feeds the canonical machine surface, and a typo here
 * ships to every agent that reads /skill.json.
 *
 * @param {string} dataPath absolute path to src/data/skill/skill.json
 * @returns {Promise<object>} the stable fields
 */
export async function loadSkillData(dataPath) {
  const raw = await readFile(dataPath, 'utf8');
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`${dataPath}: invalid JSON: ${err.message}`);
  }

  for (const key of REQUIRED_STABLE_KEYS) {
    if (!(key in data)) {
      throw new Error(`${dataPath}: missing required key "${key}"`);
    }
  }
  for (const key of BUILD_OWNED_KEYS) {
    if (key in data) {
      throw new Error(`${dataPath}: "${key}" is built from the package and must not appear in the source`);
    }
  }

  const { destinations } = data;
  if (!destinations || typeof destinations !== 'object' || Array.isArray(destinations)) {
    throw new Error(`${dataPath}: "destinations" must be an object mapping host → install directory`);
  }
  const hosts = Object.keys(destinations);
  if (hosts.length === 0) {
    throw new Error(`${dataPath}: "destinations" must name at least one host`);
  }
  for (const host of hosts) {
    const destination = destinations[host];
    if (typeof destination !== 'string' || !destination.startsWith('~/')) {
      throw new Error(`${dataPath}: destinations."${host}" must start with "~/"`);
    }
    if (!destination.endsWith(DESTINATION_SUFFIX)) {
      throw new Error(`${dataPath}: destinations."${host}" must end with "${DESTINATION_SUFFIX}"`);
    }
  }

  return data;
}

/**
 * Join the stable fields with the package into the record.
 *
 * @param {object} data validated stable fields from loadSkillData()
 * @param {{ version: string, files: Array<object>, digest: string, size: number }} pkg
 * @param {string} baseUrl base URL the build targets (resolveBaseUrl())
 * @returns {SkillRecord} the record
 */
export function buildSkillRecord(data, pkg, baseUrl) {
  return {
    ...data,
    version: pkg.version,
    source: {
      type: 'archive',
      url: `${baseUrl}${skillArchivePath(pkg.version)}`,
      digest: pkg.digest,
      size: pkg.size,
      media_type: SKILL_ARCHIVE_MEDIA_TYPE,
      files: pkg.files,
    },
    install: Object.fromEntries(Object.keys(data.destinations).map((host) => [host, `anc skill install ${host}`])),
    update: 'anc skill update <host>',
    anc_min_version: SKILL_HOSTED_INSTALL_MIN_ANC,
  };
}

/**
 * The description in SKILL.md's frontmatter: the text a host's skill loader
 * reads, and the one the discovery index names for the package.
 *
 * @param {{ contents: Map<string, Buffer> }} pkg
 * @returns {string}
 */
export function skillMdDescription(pkg) {
  const skillMd = pkg.contents.get('SKILL.md');
  if (!skillMd) throw new Error('skill package: SKILL.md is not tracked');
  const block = /^---\n([\s\S]*?)\n---\n/.exec(skillMd.toString('utf8'));
  const description = block ? load(block[1])?.description : undefined;
  if (typeof description !== 'string' || description.length === 0) {
    throw new Error('skill package: SKILL.md frontmatter has no description');
  }
  return description;
}

/**
 * Emit dist/skill.json with stable byte output. Sorted keys + two-space
 * indent + trailing newline so two builds against the same input produce
 * byte-identical artifacts.
 *
 * @param {SkillRecord} record from buildSkillRecord()
 * @param {string} distDir absolute path to dist/
 */
export async function emitSkillJson(record, distDir) {
  const serialized = escapeNonAscii(`${JSON.stringify(sortKeys(record), null, 2)}\n`);
  await writeFile(join(distDir, 'skill.json'), serialized);
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortKeys(value[key]);
    }
    return sorted;
  }
  return value;
}
