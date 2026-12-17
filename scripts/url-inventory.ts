#!/usr/bin/env bun
// Records every URL production serves into tests/fixtures/url-inventory.json,
// which tests/url-inventory.test.ts holds the built site to. A capture is of
// the site as it is, so it runs once, before a content change lands.
//
//   bun run build && bun scripts/url-inventory.ts
//
// Reads production's sitemap, the markdown twin of each page it lists,
// /llms.txt and the agent-skills index, with GET only. Each URL is `build`,
// which the fixture holds, or `worker-record`: a website's /score/<host> page
// and its twin, rendered from stored records the build does not have.

import '../tests/bun-setup';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { laneOf, SCORE_PREFIX, splitRepresentation } from '../src/shared/audit-routes';
import { requireDistBuild } from '../tests/helpers/dist';

const ORIGIN = 'https://anc.dev';
const USER_AGENT = 'anc-url-inventory/1.0';
const REPO_ROOT = join(import.meta.dir, '..');
const DIST_DIR = join(REPO_ROOT, 'dist');
const FIXTURE = join(REPO_ROOT, 'tests/fixtures/url-inventory.json');

async function get(path: string, accepted: number[] = [200]): Promise<Response> {
  const response = await fetch(`${ORIGIN}${path}`, { headers: { 'User-Agent': USER_AGENT }, redirect: 'manual' });
  if (!accepted.includes(response.status)) throw new Error(`GET ${ORIGIN}${path} answered ${response.status}`);
  return response;
}

/** A production URL as the path the redirect table matches, or null off this origin. */
function toPath(url: string): string | null {
  const { origin, pathname } = new URL(url, ORIGIN);
  if (origin !== ORIGIN) return null;
  if (pathname === '/') return pathname;
  return pathname.replace(/\/$/, '').replace(/\.html$/, '');
}

function twinOf(path: string): string {
  if (path === '/') return '/index.md';
  return path.startsWith(SCORE_PREFIX) ? `${path}/md` : `${path}.md`;
}

/** A website result page or twin, which the Worker renders from a stored record. */
function isWorkerRecord(path: string): boolean {
  const split = splitRepresentation(path);
  if (split === null || laneOf(split.target) !== 'web') return false;
  return !existsSync(join(DIST_DIR, SCORE_PREFIX, `${split.target}.html`));
}

async function main(): Promise<number> {
  if (process.argv.length > 2) {
    console.error(`url-inventory.ts takes no arguments: it captures production into ${FIXTURE}.`);
    return 2;
  }
  if (existsSync(FIXTURE)) {
    console.error(`${FIXTURE} exists. It records the site before a content change; remove it to capture again.`);
    return 1;
  }
  requireDistBuild(DIST_DIR);
  const { inventoryFailure, sendToBuiltSite } = await import('../tests/helpers/url-inventory');
  const send = sendToBuiltSite(DIST_DIR);

  const sitemap = await (await get('/sitemap.xml')).text();
  const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => toPath(loc));
  const llms = await (await get('/llms.txt')).text();
  const linked = [...llms.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map(([, url]) => toPath(url));
  const index = (await (await get('/.well-known/agent-skills/index.json')).json()) as { skills: { url: string }[] };
  const skills = index.skills.map((skill) => toPath(skill.url));

  const listed = [...pages, ...linked, ...skills].filter((path): path is string => path !== null);
  const twins: string[] = [];
  const dead: string[] = [];
  for (const path of pages.filter((p): p is string => p !== null)) {
    // A website result's twin is rendered from the same record as its page, so it needs no request.
    if (!isWorkerRecord(path)) await get(twinOf(path), [200, 301]).catch((error: Error) => dead.push(error.message));
    twins.push(twinOf(path));
  }
  if (dead.length > 0) {
    console.error(`${dead.length} markdown twin(s) production does not serve:\n  ${dead.join('\n  ')}`);
    return 1;
  }

  const urls: string[] = [];
  const workerRecord: string[] = [];
  const unresolved: string[] = [];
  for (const path of [...new Set([...listed, ...twins])].sort()) {
    if (isWorkerRecord(path)) {
      workerRecord.push(path);
      continue;
    }
    const failure = await inventoryFailure(send, path);
    if (failure === null) urls.push(path);
    else unresolved.push(failure);
  }
  if (unresolved.length > 0) {
    console.error(`${unresolved.length} production URL(s) the built site does not answer:\n  ${unresolved.join('\n  ')}`);
    return 1;
  }

  const inventory = {
    captured_at: new Date().toISOString(),
    listed: { sitemap: pages.length, twins: twins.length, llms_txt: linked.length, agent_skills: skills.length },
    sources: { build: urls.length, 'worker-record': workerRecord.length },
    urls,
  };
  writeFileSync(FIXTURE, `${JSON.stringify(inventory, null, 2)}\n`);
  console.log(`wrote ${urls.length} build URLs (${workerRecord.length} worker-record) to ${FIXTURE}`);
  return 0;
}

process.exit(await main());
