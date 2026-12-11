// Reads of the GitHub REST API with the job's token.

import { type Deps, errorText, USER_AGENT } from './contract';

export class GitHubError extends Error {
  constructor(
    readonly path: string,
    detail: string,
  ) {
    super(`GET ${path}: ${detail}`);
  }
}

export async function github<T>(deps: Deps, path: string): Promise<T> {
  let response: Response;
  try {
    response = await deps.fetch(`https://api.github.com/${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${deps.env.GH_TOKEN}`,
        'user-agent': USER_AGENT,
        'x-github-api-version': '2022-11-28',
      },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new GitHubError(path, errorText(error));
  }
  if (!response.ok) throw new GitHubError(path, `HTTP ${response.status}`);
  try {
    return (await response.json()) as T;
  } catch (error) {
    throw new GitHubError(path, errorText(error));
  }
}
