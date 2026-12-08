// Live-scoring orchestration — install + anc audit inside a Sandbox DO,
// with two-phase egress enforced via the SDK's named outbound handlers.
// The DO class in ./do.ts holds the static `outboundHandlers` map; this
// module orchestrates the per-request install + score flow by calling
// `setOutboundHandler` and `exec` against the DO instance it's passed.
//
// Pure orchestration — no SDK class imports beyond a type-only reference
// for the parameter type. Lets `tests/score-do.test.ts` exercise the
// two-phase ordering invariant against a hand-rolled Container-like
// stub without instantiating the real Sandbox class.
//
// Per-PM install command table mirrors a per-package-manager script-
// execution audit: `npm` and `bun` carry `--ignore-scripts`; `pip`
// carries `--only-binary=:all:`; `cargo binstall` is binary-only by
// design; `uv tool install` uses uv's own resolver (binary-only by
// default for wheel-bearing packages). `brew` returns null from
// installCommandFor() so the resolveSpec() discovery-fallback in resolve-spec.ts
// (2026-05-18 rework) can translate `brew install <tool>` inputs to
// whatever cargo / npm / pip / go alternative the discovery chain finds
// for the brew formula's GitHub repo. brew-only tools (no other PM)
// bounce as install_unsupported with pm=brew_only.

import type { Sandbox } from '@cloudflare/sandbox';
import type { CliPhase } from '../../shared/audit-events';
import type { GitCloneInstall, InstallSpec } from './discover-binary';
import { scorecardShapeIssue } from './scorecard-shape';
import { SDIST_TRUSTED_NAMES } from './sdist-allowlist';
import { validBranchName } from './validate';

// Per-clone destination — fixed name keeps the path predictable for the
// `anc audit <path>` invocation and the cleanup post-score (the warm
// container session may reuse this DO instance for the next request).
// Lives under /tmp so it's wiped by the container's tmpfs semantics.
const CLONE_DEST = '/tmp/anc-clone-target';

// Every install and audit runs as the image's anc-audit user. The wrapper
// inherits the session environment and overrides only these variables, and
// sets the working directory because the SDK session starts in /root.
const AUDIT_UID = 1000;
const AUDIT_HOME = '/home/anc-audit';
const AUDIT_PREFIX = `${AUDIT_HOME}/.local`;
const AUDIT_BIN = `${AUDIT_PREFIX}/bin`;
const AUDITOR = '/usr/local/bin/anc';
const EMPTY_REPO = '/opt/anc-empty';
const ROOT_OWNED_PATH =
  '/usr/local/bin:/usr/local/cargo/bin:/usr/local/go/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin';
const AUDIT_PATH = `${AUDIT_BIN}:${ROOT_OWNED_PATH}`;
const DROP_TO_AUDIT_USER = `setpriv --reuid=${AUDIT_UID} --regid=${AUDIT_UID} --clear-groups --no-new-privs --bounding-set=-all --inh-caps=-all`;
const INSTALL_PREFIX_ENV = [
  `BUN_INSTALL=${AUDIT_PREFIX}`,
  `UV_TOOL_BIN_DIR=${AUDIT_BIN}`,
  `UV_TOOL_DIR=${AUDIT_HOME}/.local/share/uv/tools`,
  `npm_config_prefix=${AUDIT_PREFIX}`,
  'npm_config_ignore_scripts=true',
  'PIP_USER=1',
].join(' ');
// Where a global install under each prefix above keeps a package's own files.
const GLOBAL_PACKAGE_ROOT = {
  npm: `${AUDIT_PREFIX}/lib/node_modules`,
  bun: `${AUDIT_PREFIX}/install/global/node_modules`,
} as const;
// Without these, anc reads an .anc.toml from the audited package's own files.
const COMMAND_AUDIT_CONFIG_ENV = `AGENTNATIVE_REPO=${EMPTY_REPO} AGENTNATIVE_HOME_CONFIG=/dev/null`;
const AUDITOR_NOT_WRITABLE_CHECK = `${DROP_TO_AUDIT_USER} /usr/bin/test ! -w ${AUDITOR} -a ! -w /usr/local/bin`;

function asAuditUser(path: string): string {
  return `${DROP_TO_AUDIT_USER} env -C ${AUDIT_HOME} HOME=${AUDIT_HOME} PATH=${path}`;
}

// The install PATH holds root-owned directories only, so a package's own
// `bash` or tool of the same name cannot run in place of the real one.
function installCommand(command: string): string {
  return `${asAuditUser(ROOT_OWNED_PATH)} ${INSTALL_PREFIX_ENV} /bin/bash -c ${shellQuote(command)}`;
}

// `env` resolves the program it starts on the PATH it was just given, so the
// program is named absolutely whenever the audit user's directory is on it.
function whichCommand(binary: string): string {
  return `${asAuditUser(AUDIT_PATH)} /usr/bin/which ${shellQuote(binary)}`;
}

function auditorCommand(ancCommand: string, configEnv = ''): string {
  const env = configEnv ? `${asAuditUser(AUDIT_PATH)} ${configEnv}` : asAuditUser(AUDIT_PATH);
  return `unshare --net -- ${env} ${AUDITOR}${ancCommand.slice('anc'.length)}`;
}

// ---------------------------------------------------------------------------
// Result + error types
// ---------------------------------------------------------------------------

export type ScoreSuccess = {
  ok: true;
  value: {
    scorecard: unknown;
    anc_version: string;
    // Wall-clock duration of the install exec, captured around the
    // single `sandbox.exec(installCmd, ...)` call. Null only for paths
    // that never reach this orchestrator (the DO never runs); inside
    // runScore the install always runs before a success, so this is
    // always populated on the ok-true branch. Threaded through the
    // DO success envelope so handler.ts can populate the AE
    // `install ms` slot without a second timing surface.
    install_ms: number;
    // Wall-clock duration of the anc audit exec. Same shape +
    // rationale as install_ms; populated on the ok-true branch.
    anc_audit_ms: number;
    // The commit a source clone checked out, when the clone printed it.
    source_sha?: string;
  };
};

/** The phases the sandbox reports, in order; the endpoint owns `resolving`. */
export type SandboxPhase = Exclude<CliPhase, 'resolving'>;

export type ScoreOptions = {
  /** Called at each phase boundary, before the step the phase names runs. */
  onPhase?: (phase: SandboxPhase) => void;
};

export type ScoreFailure = {
  ok: false;
  error: ScoreErrorCode;
  details?: string;
};

export type ScoreResult = ScoreSuccess | ScoreFailure;

export type ScoreErrorCode =
  // Install path classes (gate F4 — three distinct error tags).
  | 'install_unsupported' // brew on Alpine; bounce at the install table.
  | 'chain_resolved_install_failed' // install command returned non-zero.
  | 'chain_resolved_no_binary_produced' // install succeeded but `which <binary>` missed.
  // Exec failure classes.
  | 'anc_version_unreadable' // anc --version returned no parseable version.
  | 'anc_audit_failed' // no parseable JSON envelope, or one that is not a scorecard.
  // Wall-clock.
  | 'timeout'
  // No container instance could be started for the run.
  | 'sandbox_busy';

// Marker tokens the direct-install command emits so the orchestrator can
// classify shell-subshell failures into specific error details (Fix 3 —
// gate-capture). Each `GATE:<name>` line is written to stderr BEFORE the
// shell step it labels runs; on subshell failure the LAST GATE marker
// names the step that failed. `DETAILS:<text>` carries a step-specific
// message into the orchestration. `DETECTED_BINARY=<name>` is emitted to
// stdout on success so auto-detect (Fix 1) can rename spec.binary to the
// archive's actual executable rather than guessing it's the repo name.
const GATE_PREFIX = 'GATE:';
const DETAILS_PREFIX = 'DETAILS:';
const DETECTED_BINARY_PREFIX = 'DETECTED_BINARY=';

// A direct install may not take this name, so an archive's own `anc` never
// lands on the auditor's path.
const AUDITOR_BINARY = 'anc';
const RESERVED_NAME_NOTE = `The name ${AUDITOR_BINARY} is reserved.`;
const SOURCE_SHA_PREFIX = 'SOURCE_SHA=';

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

// Capability surface this module needs from the DO instance. Typed as a
// structural subset of the real Sandbox class so tests can pass a plain
// object with these two methods and the call-order invariant is
// observable from outside the class.
export type ContainerLike = {
  setOutboundHandler<P = unknown>(name: string, params?: P): Promise<void>;
  exec(command: string, options?: { timeout?: number }): Promise<ExecLike>;
};

export type ExecLike = {
  success: boolean;
  stdout: string;
  stderr: string;
  exitCode?: number;
};

// Quick static-shape sanity check: the real Sandbox class implements
// the ContainerLike surface (the assignability check fires at compile
// time if SDK drift removes either method).
type _ContainerLikeShapeCheck = Sandbox extends ContainerLike ? true : never;
const _shapeCheck: _ContainerLikeShapeCheck = true;
void _shapeCheck;

export const TOTAL_TIMEOUT_MS = 60_000; // R7 — install + score combined.
const SHORT_EXEC_TIMEOUT_MS = 5_000; // `which`, `anc --version`.

// Per-PM install-host allowlists. Only these hosts are reachable during
// Phase 1 install for each PM; Phase 2 (anc audit) blocks all hosts.
// Tightening or relaxing this map changes the security baseline — pair
// any update with a refresh of the script-execution audit row.
//
// GitHub release downloads (cargo-binstall, go install with GitHub-hosted
// modules, direct binary URLs) hit api.github.com for release metadata,
// then github.com for the download URL, which 302-redirects to one of
// several CDN hosts under `*.githubusercontent.com`
// (`objects.githubusercontent.com`, `release-assets.githubusercontent.com`,
// `codeload.githubusercontent.com`, `raw.githubusercontent.com`, etc.).
// The list shifts over time — GitHub moved release assets from
// `objects.` to `release-assets.` mid-2024 and may shift again. The
// wildcard `*.githubusercontent.com` entry (matched by the
// hostnameAllowed helper in do.ts) covers the moving CDN target so we
// don't keep playing whack-a-mole as GitHub rotates infrastructure.
// api.github.com queries are subject to the anonymous rate limit
// (60/hr/IP, pooled across CF egress IPs) — separate runtime risk.
const GITHUB_RELEASE_HOSTS = [
  'api.github.com',
  'github.com',
  'codeload.github.com',
  '*.githubusercontent.com',
] as const;

const INSTALL_HOSTS: Record<string, readonly string[]> = {
  // `index.crates.io` is the sparse-index host (default in cargo
  // 1.70+); cargo-binstall hits it for `config.json` before any crate
  // download. Older `crates.io` redirects there, but the sparse index
  // is the direct path. Without it, cargo-binstall fails with
  // `403 Forbidden for url (https://index.crates.io/config.json)`.
  'cargo-binstall': ['crates.io', 'static.crates.io', 'index.crates.io', ...GITHUB_RELEASE_HOSTS],
  pip: ['pypi.org', 'files.pythonhosted.org'],
  // uv hits the same wheel-hosting hosts as pip — pypi.org for metadata
  // and files.pythonhosted.org for wheel downloads — but via a
  // different client + resolver path that we hope sidesteps Bug M
  // (pip metadata 403 via CF fetch passthrough).
  uv: ['pypi.org', 'files.pythonhosted.org'],
  npm: ['registry.npmjs.org'],
  // bun's `add -g` resolves from npm — `registry.npmjs.org` is the
  // only host the install path needs.
  bun: ['registry.npmjs.org'],
  go: ['proxy.golang.org', 'sum.golang.org', ...GITHUB_RELEASE_HOSTS],
} as const;

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

export async function score(sandbox: ContainerLike, spec: InstallSpec, opts: ScoreOptions = {}): Promise<ScoreResult> {
  return await Promise.race([runScore(sandbox, spec, opts.onPhase ?? (() => {})), timeoutAfter(TOTAL_TIMEOUT_MS)]);
}

async function runScore(
  sandbox: ContainerLike,
  spec: InstallSpec,
  phase: (phase: SandboxPhase) => void,
): Promise<ScoreResult> {
  const installCmd = installCommandFor(spec);
  if (!installCmd) {
    return { ok: false, error: 'install_unsupported', details: `pm=${spec.pm}` };
  }
  const hosts = installHostsFor(spec);
  let binary = spec.binary;

  // Phase 1 — allow install hosts. Setting the handler BEFORE exec is the
  // safety invariant covered by tests/score-do.test.ts scenario (b).
  await sandbox.setOutboundHandler<{ allowedHostnames: string[] }>('allowedInstall', {
    allowedHostnames: [...hosts],
  });

  const writeCheck = await sandbox.exec(AUDITOR_NOT_WRITABLE_CHECK, { timeout: SHORT_EXEC_TIMEOUT_MS });
  if (!writeCheck.success) {
    throw new Error('audit user can write the auditor');
  }

  phase('installing');
  const installStart = Date.now();
  const installResult = await sandbox.exec(installCommand(installCmd), { timeout: TOTAL_TIMEOUT_MS });
  const installMs = Date.now() - installStart;
  if (!installResult.success) {
    // Gate-capture (Fix 3): direct-install commands emit `GATE:<step>` markers
    // to stderr before each step. The LAST marker names the step that
    // tripped `set -e`. If a step also emitted `DETAILS:<text>` (e.g. the
    // archive listing for the no-binary-candidate case), thread that into
    // the user-facing details field instead of the raw stderr tail.
    const gateDetails = extractGateDetails(installResult.stderr);
    // Path-traversal short-circuit: archive contained a candidate the
    // validator rejected. Bounce as no-binary-produced (an "archive
    // shipped a malformed path" case), not install_failed.
    if (gateDetails?.kind === 'no_binary_candidates') {
      return {
        ok: false,
        error: 'chain_resolved_no_binary_produced',
        details: gateDetails.details,
      };
    }
    return {
      ok: false,
      error: 'chain_resolved_install_failed',
      details: gateDetails?.details ?? (truncate(installResult.stderr) || truncate(installResult.stdout)),
    };
  }

  phase('installed');

  // Auto-detect (Fix 1): direct-install commands print
  // `DETECTED_BINARY=<name>` on stdout when the archive carried a binary
  // whose filename differs from spec.binary (the gogcli → gog case).
  // Override spec.binary so the downstream `which` gate + `anc audit
  // --command <binary>` invocation targets the file that actually got
  // installed. The detected name is the basename, character-validated
  // by the install command's filter before it lands here.
  if (spec.pm === 'npm' || spec.pm === 'bun') {
    const declared = declaredBinary(spec.binary, extractDeclaredBinaries(installResult.stdout));
    if (!declared.ok) {
      return { ok: false, error: 'chain_resolved_no_binary_produced', details: declared.details };
    }
    binary = declared.binary;
  } else {
    const detected = extractDetectedBinary(installResult.stdout);
    if (detected) {
      binary = detected;
    }
  }
  if (spec.pm === 'direct' && binary === AUDITOR_BINARY) {
    return {
      ok: false,
      error: 'chain_resolved_no_binary_produced',
      details: `Archive contains no binary named ${binary} that can be audited. ${RESERVED_NAME_NOTE}`,
    };
  }

  // Git-clone source-scoped path: no binary on PATH to verify — `anc
  // check <path>` runs against the cloned source. Skip the `which
  // <binary>` gate, which would always miss because the repo name is
  // not necessarily a CLI binary the clone produced.
  const isSourceScoped = spec.pm === 'git-clone';
  const sourceSha = isSourceScoped ? extractSourceSha(installResult.stdout) : null;

  if (!isSourceScoped) {
    // Verify the install produced a runnable binary on PATH. Catches the
    // pallets/click case (wheel installs cleanly, no console_scripts entry).
    phase('verifying');
    const whichResult = await sandbox.exec(whichCommand(binary), { timeout: SHORT_EXEC_TIMEOUT_MS });
    if (!whichResult.success || !whichResult.stdout.trim()) {
      return { ok: false, error: 'chain_resolved_no_binary_produced', details: `binary=${binary}` };
    }
  }

  // Phase 2 — lock down. `anc audit` must not reach any host. Setting the
  // handler BEFORE exec is the second safety invariant covered by test
  // scenario (b).
  phase('lockdown');
  await sandbox.setOutboundHandler('noHttp');

  // Capture anc_version live from the running binary, never a build-time
  // constant — a cached scorecard must record the anc that actually
  // produced it so re-deployed sites don't lie about provenance.
  const versionResult = await sandbox.exec(auditorCommand('anc --version'), { timeout: SHORT_EXEC_TIMEOUT_MS });
  if (!versionResult.success) {
    return { ok: false, error: 'anc_version_unreadable', details: truncate(versionResult.stderr, 120) };
  }
  const ancVersion = parseAncVersion(versionResult.stdout);
  if (!ancVersion) {
    return {
      ok: false,
      error: 'anc_version_unreadable',
      details: truncate(versionResult.stdout, 120),
    };
  }

  // Run anc audit. Two invocation shapes:
  //   - binary install (default): `anc audit --command <binary>` scores
  //     the running binary's behavior against the spec.
  //   - source clone (git-clone PM, branch-scoped paste): `anc audit
  //     <clone-path>` scores the source layout + project files. The
  //     clone-path is interpolated via shellQuote and the path itself
  //     is built from the spec, NOT from user input — the user's input
  //     only flows in through the validated owner/repo/branch slots
  //     which are character-class-restricted at validate.ts.
  const auditProfile = (spec as { audit_profile?: string }).audit_profile;
  const ancAuditCmd = isSourceScoped
    ? buildAncAuditSourceCmd(spec as GitCloneInstall, auditProfile)
    : auditProfile
      ? `anc audit --command ${shellQuote(binary)} --output json --audit-profile ${shellQuote(auditProfile)}`
      : `anc audit --command ${shellQuote(binary)} --output json`;
  phase('auditing');
  const ancAuditStart = Date.now();
  const auditResult = await sandbox.exec(auditorCommand(ancAuditCmd, isSourceScoped ? '' : COMMAND_AUDIT_CONFIG_ENV), {
    timeout: TOTAL_TIMEOUT_MS,
  });
  const ancAuditMs = Date.now() - ancAuditStart;

  // anc emits a structured envelope on stdout even on non-zero exit when
  // a check produced findings. Try to parse before declaring failure.
  let scorecard: unknown;
  try {
    scorecard = JSON.parse(auditResult.stdout);
  } catch {
    if (!auditResult.success) {
      return {
        ok: false,
        error: 'anc_audit_failed',
        details: truncate(auditResult.stderr) || truncate(auditResult.stdout),
      };
    }
    return { ok: false, error: 'anc_audit_failed', details: 'anc returned non-JSON stdout' };
  }

  const shapeIssue = scorecardShapeIssue(scorecard);
  if (shapeIssue !== null) {
    return { ok: false, error: 'anc_audit_failed', details: `scorecard shape: ${shapeIssue}` };
  }

  return {
    ok: true,
    value: {
      scorecard,
      anc_version: ancVersion,
      install_ms: installMs,
      anc_audit_ms: ancAuditMs,
      ...(sourceSha ? { source_sha: sourceSha } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Install table
// ---------------------------------------------------------------------------

function installCommandFor(spec: InstallSpec): string | null {
  switch (spec.pm) {
    case 'brew':
      // brew returns null so resolveSpec() in resolve-spec.ts (Worker
      // tier post-2026-05-20) can apply the discovery-fallback before
      // this table is consulted. By the time
      // a request reaches installCommandFor() with pm=brew, the
      // fallback has already missed — i.e. no alternative PM exists
      // for the formula. score() catches the null and bounces as
      // install_unsupported with pm=brew_only (mapped through
      // resolveSpec, not here, so the user-facing detail surfaces the
      // brew_only case rather than the legacy pm=brew message).
      return null;
    case 'bun':
      // Native bun runtime ships in the image (2026-05-18 rework).
      // --ignore-scripts suppresses npm-style lifecycle hooks since
      // bun resolves from the npm registry and runs the same script
      // lifecycle as npm. --no-summary cuts noise from the install
      // output that would otherwise pollute the truncated details
      // field on failure.
      return withDeclaredBinaries(`bun add -g --ignore-scripts ${shellQuote(spec.package)}`, 'bun', spec.package);
    case 'uv':
      // Native uv (2026-05-18 rework — split from pm=pip). uv tool
      // install places the binary at $UV_TOOL_BIN_DIR (default
      // $HOME/.local/bin, covered by Dockerfile PATH). uv's resolver
      // sidesteps the pip 24+ PEP 658 metadata fast-path that 403s
      // through CF fetch passthrough for some packages (Bug M).
      return `uv tool install --no-build ${shellQuote(spec.package)}`;
    case 'cargo-binstall':
      // The image ships NO rust toolchain per
      // Premise #2 ("no compilers, no toolchains"), so the `cargo` CLI
      // does not exist — calling `cargo binstall <pkg>` would fail with
      // `cargo: command not found`. The binstall README documents the
      // standalone use case.
      //
      // --install-path overrides cargo-binstall's default
      // of $CARGO_HOME/bin (= ~/.cargo/bin), which isn't on our PATH.
      // Without it, the binary installs successfully but the post-install
      // `which <binary>` gate misses and the request bounces as
      // chain_resolved_no_binary_produced.
      return `cargo-binstall --no-confirm --no-symlinks --install-path ${AUDIT_BIN} ${shellQuote(spec.package)}`;
    case 'pip':
      // --only-binary=:all: refuses sdist execution (the setup.py
      // arbitrary-code-exec class). --no-cache-dir keeps the container
      // filesystem clean across requests on a warm DO. PIP_NO_COLOR=1
      // suppresses ANSI escape sequences in pip's progress output that
      // pollute the orchestration's error `details` field when an
      // install fails. --break-system-packages overrides PEP 668's
      // "externally-managed-environment" refusal that Debian's
      // python3-pip ships with — kept for safety even though the
      // python:3.12-slim-trixie base (2026-05-19) does NOT carry the
      // EXTERNALLY-MANAGED marker, so the flag is a no-op there.
      //
      // 2026-05-18: dropped `--use-deprecated=legacy-resolver` (Bug M
      // workaround on Alpine/musllinux). The Debian-slim rework moves
      // pip onto manylinux wheels which we believe closes the metadata
      // 403 gap; staging retest of `pip install httpie` validates.
      // Re-add this flag in a follow-up if httpie regresses.
      //
      // 2026-05-19: `--no-binary=<name1,name2,...>` selectively allows
      // sdist install for specific trusted packages (sdist-allowlist.ts).
      // Each entry has a vetted maintainer + upstream issue trail;
      // adding to the list is a deliberate security loosening for that
      // ONE package, the rest of the dep graph stays wheel-only.
      // Empty allowlist → no --no-binary flag.
      //
      // 2026-05-19: `PIP_UPLOADED_PRIOR_TO=<date>` enforces a 7-day
      // package-release delay so a fresh-publish supply-chain attack
      // has at minimum a 7-day detection window before our sandbox
      // would install it. The date is computed at exec time via shell
      // substitution so image age doesn't widen the gate; uv's
      // equivalent (UV_EXCLUDE_NEWER) is baked as an image ENV because
      // uv accepts relative durations natively. pip support is v26.0+;
      // older pip versions ignore the env var (no-op until upstream
      // lands, then the gate auto-activates on image rebuild).
      // `PIP_DISABLE_PIP_VERSION_CHECK=1` suppresses the "A new release
      // of pip is available" stderr notice. It's also baked as an image
      // ENV in docker/sandbox/Dockerfile so future builds carry it
      // intrinsically; the inline pass here keeps the
      // currently-deployed image quiet until the next rebuild lands.
      return (
        `PIP_UPLOADED_PRIOR_TO=$(date -u -d '7 days ago' +%Y-%m-%dT%H:%M:%SZ) ` +
        `PIP_DISABLE_PIP_VERSION_CHECK=1 ` +
        `PIP_NO_COLOR=1 pip install --only-binary=:all:` +
        (SDIST_TRUSTED_NAMES ? ` --no-binary=${SDIST_TRUSTED_NAMES}` : '') +
        ` --no-cache-dir --break-system-packages ${shellQuote(spec.package)}`
      );
    case 'npm':
      // --ignore-scripts suppresses preinstall/install/postinstall
      // lifecycle hooks — keeps Phase 1 egress from being abused by
      // lifecycle scripts before the Phase 2 lockdown fires. For a git
      // dependency, the image's npm (11 or later) is what skips `prepare`
      // under this setting, and npm_config_ignore_scripts states it for the
      // inner npm such a dependency starts. A full-commit dependency on a
      // hosted repository arrives as a tarball; --git=/bin/false fails the
      // rest.
      return withDeclaredBinaries(
        `npm install -g --ignore-scripts --git=/bin/false ${shellQuote(spec.package)}`,
        'npm',
        spec.package,
      );
    case 'go':
      // pm=go bounces here so resolveSpec()'s go discovery-fallback
      // (resolve-spec.ts:resolveGoFallback) translates `go install <module>`
      // inputs upstream of this layer. If a request reaches
      // installCommandFor() with pm=go the fallback has already
      // missed, which means the module isn't on github.com OR the
      // repo has no GitHub release binary — both flagged as
      // install_unsupported pm=go_no_binary by resolveSpec. The null
      // here is a safety net; sandbox-exec wouldn't otherwise know
      // whether to compile (we ship no toolchain) or bounce.
      return null;
    case 'git-clone':
      // Branch-scoped source clone. The branch name was validated at
      // validate.ts (BRANCH_NAME_RE + explicit
      // `..` reject) AND re-validated at the DO boundary (do.ts
      // resolveSpec in resolve-spec.ts). buildGitCloneCommand() refuses to emit a command
      // for a branch that fails the validBranchName check — defense
      // in depth so a future caller that builds an InstallSpec
      // directly (skipping validate.ts AND resolveSpec) still can't
      // smuggle shell metacharacters through. Returns null when the
      // branch fails late-stage validation, which collapses to
      // install_unsupported with pm=git-clone.
      return buildGitCloneCommand(spec);
    case 'direct':
      // Archive download + extract to the audit user's bin directory. The user-pasted
      // URL is the trust boundary; SHA verification is not done at
      // this layer (no known-good SHA available for arbitrary user
      // input). -L follows redirects so github.com release URLs that
      // 302 to objects.githubusercontent.com resolve correctly (the
      // allowlist expansion in installHostsFor covers the CDN host).
      //
      // 2026-05-18 (Bug N): dispatch extraction on URL extension. The
      // legacy single-form `tar xz` worked for .tar.gz/.tgz only;
      // many newer Rust tools (csvlens, etc.) ship .tar.xz exclusively
      // for compression, plus .zip / .tar.bz2 appear in the wild.
      // .tar.gz / .tgz   → tar xz
      // .tar.xz / .txz   → tar xJ  (requires xz-utils in image)
      // .tar.bz2 / .tbz2 → tar xj  (requires bzip2 in image)
      // .zip             → unzip into a tmp dir, install matched binary
      // Anything else    → falls through to tar xz (preserves legacy
      //                    behavior, will fail loud on unsupported
      //                    formats so the bounce is visible).
      return directInstallCommand(spec.url, spec.binary);
    default: {
      // Exhaustiveness check — adding a new PM to the InstallSpec union
      // is a compile error here until the table is updated.
      const _exhaustive: never = spec;
      void _exhaustive;
      return null;
    }
  }
}

// Dispatch the direct-PM install command on archive extension. Kept
// alongside installCommandFor() (vs. inlined) so the per-extension
// shapes are individually testable and the test file pins each form.
//
// All formats extract into a per-invocation tmp dir, then `find` an
// executable and `install` it to the audit user's bin directory. A streaming
// `tar -C <bin>/` fails for archives whose binary is
// nested inside a top-level directory (csvlens ships
// `csvlens-x86_64-unknown-linux-musl/csvlens`); the recursive find+install
// shape handles both flat and nested layouts.
//
// Auto-detect (Fix 1): instead of `find -name <expectedBinary>` (which
// fails the moment an archive ships a binary whose filename doesn't
// match the GitHub repo name — the gogcli/openclaw case, repo=gogcli but
// archive contains `gog`), the install command lists ALL executables in
// the archive, filters out known documentation/manifest filenames, and
// picks the best candidate via a scoring tiebreaker (exact-match to the
// preferred name wins; otherwise repo-name substring; otherwise shortest
// name; ties broken by lexicographic order for determinism). The chosen
// file is installed under its OWN basename, and that basename is echoed
// to stdout as `DETECTED_BINARY=<name>` so runScore() can override
// spec.binary before the `which <binary>` gate + `anc audit --command
// <binary>` invocation run.
//
// Gate-capture (Fix 3): each pipeline step echoes `GATE:<name>` to
// stderr BEFORE running. On `set -e` failure the final GATE marker
// names the step that tripped, and a step-specific `DETAILS:<text>`
// stderr line carries enough context to user-render an honest bounce
// (archive listing for no-candidates case, etc.).
//
// Path-traversal: the candidate filter rejects any path segment
// containing `..` or starting with `/` (absolute paths from a maliciously
// crafted archive). Tar's own `--no-same-owner --no-same-permissions`
// flags + the per-request mktemp prefix close the rest of the attack
// surface; the candidate-name regex is defense in depth.
function directInstallCommand(url: string, preferredBinary: string): string {
  const lower = url.toLowerCase();
  const qUrl = shellQuote(url);
  // The preferred-binary hint passes through awk as a variable; awk
  // single-quote escapes are handled by the surrounding shell quote.
  const qPreferred = shellQuote(preferredBinary);
  let extractCmd: string;
  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
    extractCmd = `tar xzf "$tmp/a" -C "$tmp/x"`;
  } else if (lower.endsWith('.tar.xz') || lower.endsWith('.txz')) {
    extractCmd = `tar xJf "$tmp/a" -C "$tmp/x"`;
  } else if (lower.endsWith('.tar.bz2') || lower.endsWith('.tbz2')) {
    extractCmd = `tar xjf "$tmp/a" -C "$tmp/x"`;
  } else if (lower.endsWith('.zip')) {
    extractCmd = `unzip -q "$tmp/a" -d "$tmp/x"`;
  } else {
    // Unknown extension: attempt gzip-tar as a last resort. Fails loud
    // on mismatch; orchestration bounces as chain_resolved_install_failed.
    extractCmd = `tar xzf "$tmp/a" -C "$tmp/x"`;
  }
  // Wrapped in `( ... )` subshell so `set -e` exits the subshell on
  // failure rather than the persistent container shell session (which
  // would kill the session and 1101-error every subsequent request
  // routed to this DO instance — SessionTerminatedError).
  //
  // The candidate-listing pipeline:
  //   1. find executables (perm /111) under the extraction root, print
  //      paths relative to it (-printf '%P\n').
  //   2. grep -v out doc/manifest filenames (LICENSE, README, etc.) and
  //      known non-binary extensions (.md, .txt, .html, .json, ...).
  //   3. grep -v out any path containing `..` (path-traversal guard) or
  //      starting with `/` (absolute path from malicious archive).
  // awk scores each candidate by name match + shortness; tie-broken by
  // lex order. The exit-code-11 path emits a DETAILS:<list> line so the
  // user-facing bounce can name the files it saw.
  return (
    `( set -e; ` +
    `tmp=$(mktemp -d); ` +
    `mkdir "$tmp/x"; ` +
    `echo '${GATE_PREFIX}download' >&2; ` +
    `curl -fsSL ${qUrl} -o "$tmp/a" 2>"$tmp/curl_err" || ` +
    `{ echo "${DETAILS_PREFIX}Download failed: $(cat "$tmp/curl_err" | head -c 200)" >&2; exit 10; }; ` +
    `echo '${GATE_PREFIX}extract' >&2; ` +
    `${extractCmd} 2>"$tmp/ext_err" || ` +
    `{ echo "${DETAILS_PREFIX}Extract failed: $(cat "$tmp/ext_err" | head -c 200)" >&2; exit 12; }; ` +
    `echo '${GATE_PREFIX}find_binary' >&2; ` +
    `candidates=$(find "$tmp/x" -type f -perm /111 -printf '%P\\n' 2>/dev/null | ` +
    `grep -viE '(^|/)(LICEN[CS]E|README|CHANGELOG|NOTICE|AUTHORS|COPYING|MANIFEST|Makefile|\\.gitignore)([._-].*)?$' | ` +
    `grep -viE '\\.(md|markdown|txt|html|htm|json|yml|yaml|toml|xml|cfg|ini|sh|bat|cmd|py|rb|pl)$' | ` +
    `grep -vE '(^|/)\\.\\.(/|$)' | ` +
    `grep -vE '^/' || true); ` +
    `if [ -z "$candidates" ]; then ` +
    `all=$(find "$tmp/x" -type f -printf '%P\\n' 2>/dev/null | head -10 | tr '\\n' ' '); ` +
    `echo "${DETAILS_PREFIX}Archive contains no binary named ${preferredBinary}. Files seen: $all" >&2; ` +
    `exit 11; ` +
    `fi; ` +
    `best=$(printf '%s\\n' "$candidates" | awk -v pref=${qPreferred} '` +
    `{ ` +
    `n=split($0, parts, "/"); name=parts[n]; ` +
    `score=0; ` +
    `if (name == pref) score=1000; ` +
    `else if (index(name, pref) > 0) score=500; ` +
    `if (name !~ /\\./) score+=10; ` +
    `score -= length(name); ` +
    `if (score > best_score || best == "") { best_score=score; best=$0 } ` +
    `} END { print best }'); ` +
    `detected=$(basename "$best"); ` +
    `if [ "$detected" = ${AUDITOR_BINARY} ]; then ` +
    `echo "${DETAILS_PREFIX}Archive contains no binary named ${preferredBinary} that can be audited. ${RESERVED_NAME_NOTE}" >&2; ` +
    `exit 11; ` +
    `fi; ` +
    `echo '${GATE_PREFIX}install_binary' >&2; ` +
    `install -m 0755 "$tmp/x/$best" "${AUDIT_BIN}/$detected" 2>"$tmp/inst_err" || ` +
    `{ echo "${DETAILS_PREFIX}Install staging failed: $(cat "$tmp/inst_err" | head -c 200)" >&2; exit 13; }; ` +
    `rm -rf "$tmp"; ` +
    `echo "${DETECTED_BINARY_PREFIX}$detected" )`
  );
}

// A package's `bin` names the commands its global install links: a string
// `bin` names one, after the package name without its scope, and an object
// `bin` names its keys. The install's own output goes to stderr, so stdout
// carries one DETECTED_BINARY=<name> line per declared command and nothing
// else. Each name is percent-encoded, which leaves a valid command name as
// it is and keeps any other name on one line, unchanged by trimming, so the
// name check sees the name exactly as declared. A package.json the reader
// cannot read fails the install.
const DECLARED_BINARIES_SCRIPT =
  'const p=JSON.parse(require("fs").readFileSync(process.argv[1]+"/package.json","utf8"));' +
  'const b=p.bin;' +
  'const names=typeof b==="string"?(typeof p.name==="string"?[p.name.split("/").pop()]:[])' +
  ':b&&typeof b==="object"&&!Array.isArray(b)?Object.keys(b):[];' +
  `for(const n of names)process.stdout.write("${DETECTED_BINARY_PREFIX}"+encodeURIComponent(n)+"\\n");`;

function withDeclaredBinaries(install: string, pm: keyof typeof GLOBAL_PACKAGE_ROOT, pkg: string): string {
  const packageDir = `${GLOBAL_PACKAGE_ROOT[pm]}/${registryName(pkg)}`;
  return `${install} >&2 && node -e ${shellQuote(DECLARED_BINARIES_SCRIPT)} ${shellQuote(packageDir)}`;
}

// The package name a registry token installs under: `@scope/name@1.0.0` is
// `@scope/name`, `name@latest` is `name`.
function registryName(pkg: string): string {
  const version = pkg.indexOf('@', 1);
  return version === -1 ? pkg : pkg.slice(0, version);
}

type DeclaredBinary = { ok: true; binary: string } | { ok: false; details: string };

// The requested name is kept when the package declares it, so a package
// declaring several commands, one named after the package, audits as before.
// Otherwise the one declared command is the binary, when it passes the same
// name check and reserved name as a direct install's detected binary.
function declaredBinary(requested: string, declared: string[]): DeclaredBinary {
  if (declared.includes(requested)) return { ok: true, binary: requested };
  const [only] = declared;
  if (declared.length === 1 && isDetectedBinaryName(only) && only !== AUDITOR_BINARY) {
    return { ok: true, binary: only };
  }
  const named = declared.map((name) => (isDetectedBinaryName(name) ? name : '(name not accepted)'));
  const reserved = declared.length === 1 && only === AUDITOR_BINARY ? `. ${RESERVED_NAME_NOTE}` : '';
  return {
    ok: false,
    details: truncate(`binary=${requested}; declared commands: ${named.join(', ') || 'none'}${reserved}`),
  };
}

function installHostsFor(spec: InstallSpec): readonly string[] {
  if (spec.pm === 'git-clone') {
    // git clone over https hits github.com directly; for some repos the
    // server-side may 302 to codeload.github.com for the pack file. Both
    // are in the GITHUB_RELEASE_HOSTS set already, plus the
    // `*.githubusercontent.com` wildcard covers any future redirect target.
    return GITHUB_RELEASE_HOSTS;
  }
  if (spec.pm === 'direct') {
    try {
      const host = new URL(spec.url).hostname;
      // GitHub release download URLs (`github.com/.../releases/download/...`)
      // HTTP 302 redirect to `objects.githubusercontent.com`, sometimes
      // via `codeload.github.com` for source archives. Allow all three
      // together so `curl -fsSL` can follow the redirect chain to the
      // actual asset without the allowlist handler 403-ing the redirect
      // target. Other hosts (e.g. a direct CDN URL) get only the
      // declared hostname.
      if (host === 'github.com' || GITHUB_RELEASE_HOSTS.includes(host as (typeof GITHUB_RELEASE_HOSTS)[number])) {
        return GITHUB_RELEASE_HOSTS;
      }
      return [host];
    } catch {
      return [];
    }
  }
  return INSTALL_HOSTS[spec.pm] ?? [];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// POSIX single-quote shell escape — wraps in `'...'` and replaces internal
// `'` with `'\''`. Safe for arbitrary user-pasted package names and URLs.
function shellQuote(s: string): string {
  return `'${s.replaceAll("'", "'\\''")}'`;
}

function parseAncVersion(stdout: string): string | null {
  // Expected forms: `anc 0.3.1`, `anc version 0.3.1`, `anc 0.3.1 (commit
  // <sha>)`. The semver match is the load-bearing part.
  const match = stdout.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
  return match ? match[1] : null;
}

// CSI (Control Sequence Introducer) escape sequences emitted by terminal-
// aware tools (pip progress bars, npm spinners) pollute the details
// field that surfaces back to the user. Strip before truncation so the
// truncated tail isn't a mangled partial escape sequence. The ESC
// (\x1b) byte is the load-bearing prefix of every ANSI CSI sequence —
// matching it literally is the point of this pattern, so the biome
// noControlCharactersInRegex lint is deliberately suppressed here.
// biome-ignore lint/suspicious/noControlCharactersInRegex: ESC is the CSI prefix; matching it is intentional
const ANSI_CSI_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;

function truncate(s: string | undefined, n = 500): string {
  if (!s) return '';
  const clean = s.replace(ANSI_CSI_RE, '');
  return clean.length > n ? `${clean.slice(0, n)}…` : clean;
}

function timeoutAfter(ms: number): Promise<ScoreFailure> {
  return new Promise((resolve) => {
    setTimeout(() => resolve({ ok: false, error: 'timeout' }), ms);
  });
}

// Parse the DETECTED_BINARY=<name> line emitted by directInstallCommand.
// Returns the basename of the file the install path actually staged in
// the audit user's bin directory, or null if the marker is absent (any non-direct PM
// install command, or a future direct-install variant that doesn't
// emit the marker). The name is filename-character-restricted before
// it lands back in spec.binary, since downstream it shell-quotes the
// value rather than re-validating its shape.
export function extractDetectedBinary(stdout: string): string | null {
  return extractTrailingMarker(stdout, DETECTED_BINARY_PREFIX, isDetectedBinaryName);
}

// A detected or declared name reaches the `which` check and `anc audit
// --command` only when it is a command name: at most 64 characters of
// [A-Za-z0-9._-], starting with a letter or digit.
function isDetectedBinaryName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name);
}

// Every DETECTED_BINARY=<name> value an npm or bun install printed, in order
// and unchecked; declaredBinary() applies the name check.
function extractDeclaredBinaries(stdout: string): string[] {
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith(DETECTED_BINARY_PREFIX))
    .map((line) => line.slice(DETECTED_BINARY_PREFIX.length).trim());
}

// The commit the clone checked out, printed by the clone command as its
// last stdout line; anything but a full lowercase hex SHA is ignored.
export function extractSourceSha(stdout: string): string | null {
  return extractTrailingMarker(stdout, SOURCE_SHA_PREFIX, (sha) => /^[0-9a-f]{40}$/.test(sha));
}

// The last stdout line carrying `prefix` whose value passes `isValid`;
// the install output is scanned from its end because the marker is
// echoed after the step it describes.
function extractTrailingMarker(stdout: string, prefix: string, isValid: (value: string) => boolean): string | null {
  const lines = stdout.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line.startsWith(prefix)) continue;
    const value = line.slice(prefix.length).trim();
    if (isValid(value)) return value;
  }
  return null;
}

// Parse GATE:<step> + DETAILS:<text> markers from the install stderr.
// Returns the highest-fidelity error description we can produce for the
// user, plus a `kind` discriminator so runScore() can re-classify the
// no-binary-candidate case (an "archive shipped only docs" miss, not an
// "install command failed" miss). Returns null when no markers were
// emitted, so the caller falls back to the raw truncated stderr.
type GateDetails = {
  kind: 'download' | 'extract' | 'no_binary_candidates' | 'install_staging' | 'unknown';
  details: string;
};
export function extractGateDetails(stderr: string): GateDetails | null {
  if (!stderr) return null;
  const lines = stderr.split(/\r?\n/);
  let lastGate: string | null = null;
  let detailsLine: string | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith(GATE_PREFIX)) {
      lastGate = line.slice(GATE_PREFIX.length).trim();
    } else if (line.startsWith(DETAILS_PREFIX)) {
      detailsLine = line.slice(DETAILS_PREFIX.length).trim();
    }
  }
  if (!lastGate && !detailsLine) return null;
  const kind: GateDetails['kind'] = detailsLine?.startsWith('Archive contains no binary named')
    ? 'no_binary_candidates'
    : detailsLine?.startsWith('Download failed')
      ? 'download'
      : detailsLine?.startsWith('Extract failed')
        ? 'extract'
        : detailsLine?.startsWith('Install staging failed')
          ? 'install_staging'
          : 'unknown';
  const details = detailsLine ?? (lastGate ? `Install step '${lastGate}' failed` : 'Install failed');
  return { kind, details: truncate(details) };
}

// ---------------------------------------------------------------------------
// Git clone install path — branch-scoped scoring
// ---------------------------------------------------------------------------

// Build the git-clone install command for a branch-scoped paste.
//
// Security shape:
//
//   - owner + repo come from validate.ts. Owner matches GitHub's own
//     username rules (alphanumeric + hyphen, no leading hyphen);
//     repo matches `[A-Za-z0-9._-]+`. Neither character class includes
//     shell metacharacters.
//   - branch is double-validated: validate.ts at the Worker boundary
//     AND resolve-spec.ts at the Worker boundary (resolveSpec).
//     buildGitCloneCommand
//     does a THIRD check via validBranchName() before string
//     interpolation as a final defense — if a future code path
//     constructs an InstallSpec directly (bypassing both upstream
//     guards), this layer still refuses unsafe branch values.
//   - Even with all that, every interpolated value flows through
//     shellQuote(), which POSIX-single-quote-escapes the value. That's
//     the load-bearing safety property: a single-quote-wrapped value
//     with internal `'` rewritten to `'\''` cannot escape the quoted
//     context regardless of regex coverage.
//
// The Sandbox SDK exposes exec(command: string) only — no argv array
// form — so shellQuote IS the trust boundary at exec time. The strict
// regex layers above shrink the attack surface; shellQuote closes it.
//
// Why `--depth 1 --no-tags --single-branch`: minimize bandwidth + time.
// A branch-scoped score doesn't need full history or sibling refs;
// the clone runs inside the 60 s combined install + score budget and
// every saved second helps the worst-case latency.
export function buildGitCloneCommand(spec: GitCloneInstall): string | null {
  if (!validBranchName(spec.branch)) return null;
  // owner + repo shape is enforced by validate.ts and re-enforced at
  // the DO layer (validBranchName covers branch; the owner/repo character
  // classes are enforced before this layer is reached). shellQuote
  // remains the runtime closer.
  const repoUrl = `https://github.com/${spec.owner}/${spec.repo}.git`;
  // `( set -e; ... )` subshell so a failure mid-clone exits the
  // subshell rather than killing the container's persistent shell
  // session. `rm -rf` of the destination first handles re-runs on a
  // warm DO instance (the prior request's clone would otherwise
  // collide).
  return (
    `( set -e; rm -rf ${shellQuote(CLONE_DEST)}; ` +
    `git clone --depth 1 --no-tags --single-branch ` +
    `--branch ${shellQuote(spec.branch)} ` +
    `${shellQuote(repoUrl)} ${shellQuote(CLONE_DEST)}; ` +
    `echo "${SOURCE_SHA_PREFIX}$(git -C ${shellQuote(CLONE_DEST)} rev-parse HEAD)" )`
  );
}

// Build the `anc audit <path> --source` invocation for a source-scoped score.
// Mirrors the `--command <binary>` form's audit-profile handling. `--source`
// keeps the audit on the clone's source: without it, anc 0.6.0 exits 2 with
// `binary-ambiguous` on a repository that declares several binaries, and a
// clone carries no built binary to grade anyway.
export function buildAncAuditSourceCmd(_spec: GitCloneInstall, auditProfile: string | undefined): string {
  const path = shellQuote(CLONE_DEST);
  return auditProfile
    ? `anc audit ${path} --source --output json --audit-profile ${shellQuote(auditProfile)}`
    : `anc audit ${path} --source --output json`;
}
