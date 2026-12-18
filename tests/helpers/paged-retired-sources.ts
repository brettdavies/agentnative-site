// The real web-audit registry and remediation catalog plus one retired id that
// keeps a page of its own, which a redirected retired id does not.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as yaml from 'js-yaml';

const REPO_ROOT = join(import.meta.dir, '..', '..');
const REGISTRY_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'registry.yaml');
const REMEDIATION_PATH = join(REPO_ROOT, 'src', 'data', 'web-audit', 'remediation.yaml');

export const PAGED_RETIRED_ID = 'old-mcp-card';

/** Writes the two files into `dir` and names them. */
export async function writePagedRetiredSources(
  dir: string,
): Promise<{ registryPath: string; remediationPath: string }> {
  const registry = yaml.load(await readFile(REGISTRY_PATH, 'utf8')) as { retired: Record<string, unknown> };
  const catalog = yaml.load(await readFile(REMEDIATION_PATH, 'utf8')) as { remediation: Record<string, unknown> };
  registry.retired[PAGED_RETIRED_ID] = { successor: 'mcp-server-card', reason: 'renamed' };
  catalog.remediation[PAGED_RETIRED_ID] = { title: 'An old card is published', goal: 'g', fix: 'f' };
  const sources = { registryPath: join(dir, 'registry.yaml'), remediationPath: join(dir, 'remediation.yaml') };
  await writeFile(sources.registryPath, yaml.dump(registry));
  await writeFile(sources.remediationPath, yaml.dump(catalog));
  return sources;
}
