export const STAGING_HOSTNAME = 'agentnative-site-staging.brettdavies.workers.dev';

/**
 * Whether a URL is the staging Worker itself, over https on its default port.
 * The whole host has to match, account subdomain included, because the answer
 * decides who receives the Access service token, and an audit requests hosts a
 * site declares or redirects to. A Worker's name alone does not identify this
 * deployment.
 */
export function isStagingUrl(url: string): boolean {
  const target = new URL(url);
  return target.protocol === 'https:' && target.host === STAGING_HOSTNAME;
}

// run.sh asks the same question before it reads the token from 1Password.
if (import.meta.main) process.exit(isStagingUrl(process.argv[2] ?? '') ? 0 : 1);
