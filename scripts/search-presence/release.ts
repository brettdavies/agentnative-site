// Which production deployment a run serves. deploy.yml's production job
// declares `environment: production`, so GitHub records a deployment whose
// statuses carry a `log_url` naming the run.

import { type Deps, MonitorError } from './contract';
import { github } from './github';

interface Deployment {
  id: number;
  sha: string;
  ref: string;
  created_at: string;
}

interface Status {
  state: string;
  created_at: string;
  log_url?: string | null;
}

export interface Release {
  deployment_id: number;
  sha: string;
  /** When the production job finished, or when it started once GitHub has deleted that status. */
  deployed_at: string;
  created_at: string;
}

const PER_PAGE = 10;
const MAX_PAGES = 5;

const runOf = (logUrl: string | null | undefined): string | null =>
  /\/actions\/runs\/(\d+)\//.exec(logUrl ?? '')?.[1] ?? null;

// GitHub marks a superseded deployment `inactive`, only after a success, and
// deletes every status but the newest after 90 days.
const released = (statuses: Status[]): boolean => ['success', 'inactive'].includes(statuses[0]?.state ?? '');

function asRelease(deployment: Deployment, statuses: Status[]): Release {
  const success = statuses.find((status) => status.state === 'success');
  return {
    deployment_id: deployment.id,
    sha: deployment.sha,
    deployed_at: success?.created_at ?? deployment.created_at,
    created_at: deployment.created_at,
  };
}

export function deploymentLookup(deps: Deps) {
  const repo = deps.env.GITHUB_REPOSITORY;
  const seen = new Map<number, Status[]>();

  async function statuses(id: number): Promise<Status[]> {
    const known = seen.get(id) ?? (await github<Status[]>(deps, `repos/${repo}/deployments/${id}/statuses`));
    seen.set(id, known);
    return known;
  }

  function list(page: number, sha?: string): Promise<Deployment[]> {
    const query = `environment=production&per_page=${PER_PAGE}${sha ? `&sha=${sha}` : ''}`;
    return github<Deployment[]>(deps, `repos/${repo}/deployments?${query}${page > 1 ? `&page=${page}` : ''}`);
  }

  /** Production deployments of main, newest first. */
  async function* onMain(sha?: string): AsyncGenerator<Deployment> {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await list(page, sha);
      yield* batch.filter((deployment) => deployment.ref === 'main');
      if (batch.length < PER_PAGE) return;
    }
  }

  async function newest(sha?: string): Promise<Release | null> {
    for await (const deployment of onMain(sha)) {
      const found = await statuses(deployment.id);
      if (released(found)) return asRelease(deployment, found);
    }
    return null;
  }

  /** The error for a dispatch that names no released deployment. */
  async function notFound(sha: string | undefined): Promise<MonitorError> {
    for await (const deployment of onMain(sha)) {
      const latest = (await statuses(deployment.id))[0];
      const run = runOf(latest?.log_url);
      if (sha && latest && ['failure', 'error'].includes(latest.state) && run) {
        return new MonitorError({
          reason: 'release-not-found',
          message:
            `the production deployment of ${sha.slice(0, 7)} reads ${latest.state}: its deploy run did not finish, ` +
            'so it counts as released only once the failed jobs pass',
          value: sha,
          action: 'rerun',
          command: `gh run rerun ${run} --repo ${repo} --failed`,
        });
      }
      break;
    }
    return new MonitorError({
      reason: 'release-not-found',
      message: `no successful production deployment of main${sha ? ` for ${sha}` : ''}`,
      value: sha ?? null,
      action: 'fix-input',
      command: `gh api 'repos/${repo}/deployments?environment=production${sha ? `&sha=${sha}` : ''}'`,
    });
  }

  return {
    newest: () => newest(),

    /** The release a deploy run made, or null when it deployed nothing to production. */
    async forRun(runId: string): Promise<Release | null> {
      for (const deployment of await list(1)) {
        if (deployment.ref !== 'main') continue;
        const found = await statuses(deployment.id);
        if (found.some((s) => s.state === 'success' && runOf(s.log_url) === runId)) return asRelease(deployment, found);
      }
      return null;
    },

    async forDispatch(sha: string | undefined): Promise<Release> {
      const found = await newest(sha);
      if (found) return found;
      throw await notFound(sha);
    },

    /** The newest release created before this one. */
    async before(release: Release): Promise<Release | null> {
      for await (const deployment of onMain()) {
        if (deployment.created_at >= release.created_at) continue;
        const found = await statuses(deployment.id);
        if (released(found)) return asRelease(deployment, found);
      }
      return null;
    },
  };
}
