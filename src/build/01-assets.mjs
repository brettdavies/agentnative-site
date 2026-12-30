// Asset pipeline: copy committed static files into dist/, bundle client JS.
// CSS files are copied verbatim here; step 12 (minifyDist) shrinks them
// alongside HTML and JSON so the source-control versions stay readable
// and the wire format is consolidated in one place.

import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MUSE_CHALLENGE_PATH } from '../shared/muse-challenge.ts';
import { SITE_OG_IMAGE_PATH, SITE_OG_IMAGE_VERSIONED_PATH } from '../shared/og-card.ts';
import { CLI_OG_IMAGE_VERSIONED_PATH } from '../shared/og-image.gen.ts';
import { OPENAI_APPS_CHALLENGE_PATH } from '../shared/openai-apps-challenge.ts';
import { WEBMCP_SCRIPT } from '../shared/webmcp-script.ts';

async function copyBinary(src, dest) {
  await mkdir(join(dest, '..'), { recursive: true });
  await copyFile(src, dest);
}

/**
 * Bundle a TypeScript entry with Bun.build. Returns the bundled source
 * text. If `outPath` is provided, also writes to disk; omit it for
 * inline-only bundles (e.g. theme-init).
 */
async function bundleClient(entryPath, outPath) {
  const result = await Bun.build({
    entrypoints: [entryPath],
    target: 'browser',
    format: 'iife',
    minify: true,
  });
  if (!result.success) {
    throw new Error(`bundle failed: ${result.logs.map((l) => String(l)).join('\n')}`);
  }
  const [artifact] = result.outputs;
  const source = await artifact.text();
  if (outPath) {
    await mkdir(join(outPath, '..'), { recursive: true });
    await writeFile(outPath, source);
  }
  return source;
}

/**
 * @param {object} args
 * @param {string} args.repoRoot
 * @param {string} args.distDir
 */
export async function copyAssets({ repoRoot, distDir }) {
  // 1. foundation.css and site.css copied verbatim. Minification happens
  // in step 12 (minifyDist) so the source-control versions stay readable
  // and the pipeline has one place to look when audit-trailing wire bytes.
  const foundationSrc = join(repoRoot, 'src/styles/foundation.css');
  const foundationDest = join(distDir, 'css/foundation.css');
  await copyBinary(foundationSrc, foundationDest);

  await mkdir(join(distDir, 'css'), { recursive: true });
  const siteCss = await readFile(join(repoRoot, 'src/styles/site.css'), 'utf8');
  await writeFile(join(distDir, 'css/site.css'), siteCss);

  // 3. Fonts.
  const fonts = ['uncut-sans-variable.woff2', 'monaspace-xenon-variable.woff2'];
  await mkdir(join(distDir, 'fonts'), { recursive: true });
  for (const name of fonts) {
    await copyBinary(join(repoRoot, 'public/fonts', name), join(distDir, 'fonts', name));
  }

  // 4. The social card, under its stable path and its content-hashed one.
  for (const path of [SITE_OG_IMAGE_PATH, SITE_OG_IMAGE_VERSIONED_PATH]) {
    await copyBinary(join(repoRoot, 'public/og-image.png'), join(distDir, path));
  }
  // The CLI card ships under its content-hashed name only.
  await copyBinary(join(repoRoot, 'public/og-image-cli.png'), join(distDir, CLI_OG_IMAGE_VERSIONED_PATH));

  // 5. Favicon set. SVG is the primary surface (modern browsers); the
  // 32×32 PNG is a fallback for older Safari, apple-touch-icon-180 covers
  // iOS Home Screen pinning, and favicon.ico answers the conventional
  // request no <link> names. The logo-* files are the square marks that
  // MCP clients and directory listings render. See scripts/favicon/generate.ts.
  await copyBinary(join(repoRoot, 'public/favicon.svg'), join(distDir, 'favicon.svg'));
  await copyBinary(join(repoRoot, 'public/favicon.ico'), join(distDir, 'favicon.ico'));
  await copyBinary(join(repoRoot, 'public/favicon-32.png'), join(distDir, 'favicon-32.png'));
  await copyBinary(join(repoRoot, 'public/apple-touch-icon-180.png'), join(distDir, 'apple-touch-icon-180.png'));
  await copyBinary(join(repoRoot, 'public/logo.svg'), join(distDir, 'logo.svg'));
  await copyBinary(join(repoRoot, 'public/logo-512.png'), join(distDir, 'logo-512.png'));
  await copyBinary(join(repoRoot, 'public/logo-400.png'), join(distDir, 'logo-400.png'));
  // Launch MCP's "Featured on" badge at twice its 200 px display width, served
  // from anc.dev because the CSP's img-src admits no other origin.
  await copyBinary(
    join(repoRoot, 'public/launchmcp-featured-badge.png'),
    join(distDir, 'launchmcp-featured-badge.png'),
  );
  await copyBinary(join(repoRoot, 'public/allmcps-badge.svg'), join(distDir, 'allmcps-badge.svg'));
  // Launch Llama's badge at twice its 200 px display width, served from anc.dev
  // for the same CSP reason.
  await copyBinary(
    join(repoRoot, 'public/launchllama-featured-badge.png'),
    join(distDir, 'launchllama-featured-badge.png'),
  );
  await copyBinary(join(repoRoot, 'public/theaitoolsdir-badge.svg'), join(distDir, 'theaitoolsdir-badge.svg'));
  // Toolpilot's largest badge file is 300 px wide, shown at 200.
  await copyBinary(
    join(repoRoot, 'public/toolpilot-featured-badge.png'),
    join(distDir, 'toolpilot-featured-badge.png'),
  );
  await copyBinary(join(repoRoot, 'public/neeed-badge.svg'), join(distDir, 'neeed-badge.svg'));
  await copyBinary(join(repoRoot, 'public/toolscafe-badge.svg'), join(distDir, 'toolscafe-badge.svg'));
  await copyBinary(join(repoRoot, 'public/launchstag-badge.svg'), join(distDir, 'launchstag-badge.svg'));
  // Nick Launches' badge at twice its 244 px display width.
  await copyBinary(join(repoRoot, 'public/nicklaunches-badge.png'), join(distDir, 'nicklaunches-badge.png'));
  await copyBinary(join(repoRoot, 'public/goodaitools-badge.png'), join(distDir, 'goodaitools-badge.png'));
  await copyBinary(join(repoRoot, 'public/altern-badge.png'), join(distDir, 'altern-badge.png'));
  await copyBinary(join(repoRoot, 'public/launchscaler-badge.svg'), join(distDir, 'launchscaler-badge.svg'));

  // 6. robots.txt.
  await copyBinary(join(repoRoot, 'public/robots.txt'), join(distDir, 'robots.txt'));

  // IndexNow host-verification key file: the protocol fetches <key>.txt from
  // the host root and compares its body to the key, so the bytes ship as-is.
  const indexNowKeyFile = 'db83285bafcf4c99982c98f1041db7be.txt';
  await copyBinary(join(repoRoot, 'public', indexNowKeyFile), join(distDir, indexNowKeyFile));
  await copyBinary(join(repoRoot, 'public', OPENAI_APPS_CHALLENGE_PATH), join(distDir, OPENAI_APPS_CHALLENGE_PATH));
  const manufactVerificationFile = '.well-known/manufact-verification.txt';
  await copyBinary(join(repoRoot, 'public', manufactVerificationFile), join(distDir, manufactVerificationFile));
  await copyBinary(join(repoRoot, 'public', MUSE_CHALLENGE_PATH), join(distDir, MUSE_CHALLENGE_PATH));

  await copyBinary(join(repoRoot, 'public/media/anc-mcp-demo.mp4'), join(distDir, 'media/anc-mcp-demo.mp4'));

  // 7. Client JS.
  const themeJs = await bundleClient(join(repoRoot, 'src/client/theme.ts'), join(distDir, 'js/theme.js'));
  const surfaceJs = await bundleClient(join(repoRoot, 'src/client/surface.ts'), join(distDir, 'js/surface.js'));
  // Nav panel Escape-to-close (the checkbox itself is keyboard-operable
  // without JS). Loaded with defer from every shell alongside theme.js.
  const navJs = await bundleClient(join(repoRoot, 'src/client/nav.ts'), join(distDir, 'js/nav.js'));
  const clipboardJs = await bundleClient(join(repoRoot, 'src/client/clipboard.ts'), join(distDir, 'js/clipboard.js'));
  const leaderboardJs = await bundleClient(
    join(repoRoot, 'src/client/leaderboard.ts'),
    join(distDir, 'js/leaderboard.js'),
  );
  const webmcpJs = await bundleClient(join(repoRoot, 'src/client/webmcp.ts'), join(distDir, WEBMCP_SCRIPT));
  // Result-page Re-audit control: a countdown to refresh_after, then the same
  // transact click as the entry form.
  const reauditJs = await bundleClient(join(repoRoot, 'src/client/reaudit.ts'), join(distDir, 'js/reaudit.js'));
  // Progress page (/scoring): the stashed click or a probe, the stream, the
  // forward. The Worker-rendered page loads it; no build shell does.
  const scoringJs = await bundleClient(join(repoRoot, 'src/client/scoring.ts'), join(distDir, 'js/scoring.js'));
  // Entry form on the homepage and /audit: the lane flip, the lazy Turnstile
  // render, and the stash the progress page reads back.
  const auditEntryJs = await bundleClient(
    join(repoRoot, 'src/client/audit-entry.ts'),
    join(distDir, 'js/audit-entry.js'),
  );
  // theme-init is inlined into every HTML head — no file emitted.
  const themeInit = await bundleClient(join(repoRoot, 'src/client/theme-init.ts'));
  // lane-init is inlined into the leaderboard head only, for the same reason:
  // it has to run before the panes paint. No file emitted.
  const laneInit = await bundleClient(join(repoRoot, 'src/client/lane-init.ts'));

  return {
    themeInit,
    laneInit,
    themeJs,
    surfaceJs,
    navJs,
    clipboardJs,
    leaderboardJs,
    webmcpJs,
    reauditJs,
    scoringJs,
    auditEntryJs,
  };
}
