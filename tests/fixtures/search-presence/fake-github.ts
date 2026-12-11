// An in-memory stand-in for the GitHub REST routes the monitor reads. A route
// it does not model throws, so a test can never reach the network by accident.

import captured from './deployments.json';

export const REPO = 'brettdavies/agentnative-site';
export const REPO_ID = 1209931349;

export interface FakeDeployment {
  id: number;
  sha: string;
  ref: string;
  created_at: string;
}

export interface FakeStatus {
  state: string;
  created_at: string;
  log_url: string;
}

export interface FakeArtifact {
  id: number;
  name: string;
  expired: boolean;
  created_at: string;
}

export interface FakeGitHub {
  /** Newest first, as the API returns them. */
  deployments: FakeDeployment[];
  statuses: Record<string, FakeStatus[]>;
  /** The monitor workflow's completed runs on main. */
  runs: { id: number; head_repository: { id: number } }[];
  artifacts: Record<string, FakeArtifact[]>;
  /** A path matching this answers 500. */
  failing?: RegExp;
  /** A path matching this answers 200 with a body that is not JSON. */
  garbled?: RegExp;
}

export function capturedGitHub(): FakeGitHub {
  const copy = structuredClone(captured) as { deployments: FakeDeployment[]; statuses: Record<string, FakeStatus[]> };
  return { ...copy, runs: [], artifacts: {} };
}

export const runLog = (runId: number) => `https://github.com/${REPO}/actions/runs/${runId}/job/1`;

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

export function githubResponse(world: FakeGitHub, url: URL): Response {
  const path = url.pathname.slice(1) + url.search;
  if (world.failing?.test(path)) return new Response('boom', { status: 500 });
  if (world.garbled?.test(path)) return new Response('<html>');
  const route = url.pathname.replace(`/repos/${REPO}`, '');
  if (route === '') return json({ id: REPO_ID });
  if (route === '/deployments') {
    const sha = url.searchParams.get('sha');
    const size = Number(url.searchParams.get('per_page') ?? '30');
    const page = Number(url.searchParams.get('page') ?? '1');
    const found = world.deployments.filter((d) => !sha || d.sha === sha);
    return json(found.slice((page - 1) * size, page * size));
  }
  const status = /^\/deployments\/(\d+)\/statuses$/.exec(route);
  if (status) return json(world.statuses[status[1] ?? ''] ?? []);
  if (route === '/actions/workflows/search-presence-monitor.yml/runs') {
    const size = Number(url.searchParams.get('per_page') ?? '30');
    const page = Number(url.searchParams.get('page') ?? '1');
    return url.searchParams.get('branch') === 'main' && url.searchParams.get('status') === 'completed'
      ? json({ workflow_runs: world.runs.slice((page - 1) * size, page * size) })
      : new Response('unfiltered run list', { status: 400 });
  }
  const artifacts = /^\/actions\/runs\/(\d+)\/artifacts$/.exec(route);
  if (artifacts) return json({ artifacts: world.artifacts[artifacts[1] ?? ''] ?? [] });
  throw new Error(`fake GitHub has no route for ${path}`);
}
