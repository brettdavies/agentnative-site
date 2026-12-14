// Deterministic skill package builder. One pass turns the tracked tree under
// skill/agent-native-cli/ into the published archive, the per-file digests,
// and the private file copy the MCP skills extension reads.
//
// The archive is a gzip-compressed ustar tar with no compressor in its
// identity path: the tar bytes are fixed by the tree and the git index, and the
// gzip layer wraps them in stored deflate blocks, so the same tree yields the
// same bytes on any machine, Bun, or zlib version. Entries are ordered by
// byte order, carry mtime 0, uid and gid 0, and no user or group names. Modes
// come from the git index, never the checkout.

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  SKILL_NAME,
  SKILL_PACKAGE_PATH,
  SKILL_VERSION_POINTER_PATH,
  skillArchivePath,
} from '../shared/skill-package-routes';

export const SKILL_PACKAGE_DIR = `skill/${SKILL_NAME}`;
const PRIVATE_SKILL_DIR = `_internal/skill/${SKILL_NAME}`;

const SEGMENT = /^[A-Za-z0-9._-]+$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const MAX_PATH_BYTES = 100;
const MAX_STORED_BLOCK = 0xffff;
const BLOCK = 512;
const MODE_FILE = '100644';
const MODE_EXECUTABLE = '100755';

const REPO_PINNING_ENV = new Set([
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_PREFIX',
  'GIT_NAMESPACE',
]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function gitEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !REPO_PINNING_ENV.has(key)));
}

/**
 * List the package's tracked files with their index modes, sorted by path
 * bytes. The index is the source, so an untracked or ignored file never
 * reaches the archive.
 *
 * @param {string} repoRoot
 * @param {string} packageDir repo-relative package directory
 * @returns {Array<{ path: string, mode: string }>}
 */
export function listPackageFiles(repoRoot, packageDir = SKILL_PACKAGE_DIR) {
  const proc = Bun.spawnSync(['git', 'ls-files', '-z', '-s', '--', packageDir], { cwd: repoRoot, env: gitEnv() });
  if (proc.exitCode !== 0) {
    throw new Error(`skill package: git ls-files failed: ${proc.stderr.toString().trim()}`);
  }
  const files = proc.stdout
    .toString()
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [meta, fullPath] = line.split('\t');
      return { mode: meta.split(' ')[0], path: fullPath.slice(packageDir.length + 1) };
    });
  for (const { mode, path } of files) assertPackagePath(path, mode);
  return files.sort((a, b) => Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)));
}

function assertPackagePath(path, mode) {
  if (mode !== MODE_FILE && mode !== MODE_EXECUTABLE) {
    throw new Error(`skill package: ${path} is tracked with mode ${mode}; only regular files ship`);
  }
  const segments = path.split('/');
  if (segments.some((segment) => segment.startsWith('.'))) {
    throw new Error(`skill package: ${path} is a dotfile`);
  }
  if (Buffer.byteLength(path) > MAX_PATH_BYTES) {
    throw new Error(`skill package: ${path} is longer than ${MAX_PATH_BYTES} bytes`);
  }
  for (const segment of segments) {
    if (!SEGMENT.test(segment) || segment === '.' || segment === '..') {
      throw new Error(`skill package: ${path} has a segment outside ${SEGMENT}`);
    }
  }
}

function octal(value, width) {
  return value.toString(8).padStart(width - 1, '0');
}

function tarHeader(path, size, executable) {
  const header = Buffer.alloc(BLOCK);
  header.write(path, 0, 'ascii');
  header.write(`${octal(executable ? 0o755 : 0o644, 8)}\0`, 100, 'ascii');
  header.write(`${octal(0, 8)}\0`, 108, 'ascii');
  header.write(`${octal(0, 8)}\0`, 116, 'ascii');
  header.write(`${octal(size, 12)}\0`, 124, 'ascii');
  header.write(`${octal(0, 12)}\0`, 136, 'ascii');
  header.write('        ', 148, 'ascii');
  header.write('0', 156, 'ascii');
  header.write('ustar\0', 257, 'ascii');
  header.write('00', 263, 'ascii');
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${octal(checksum, 7)}\0`, 148, 'ascii');
  return header;
}

/**
 * Write a ustar tar of regular files: a header and zero-padded data per entry,
 * then two zero blocks.
 *
 * @param {Array<{ path: string, bytes: Buffer, executable: boolean }>} entries in archive order
 * @returns {Buffer}
 */
export function tarBytes(entries) {
  const chunks = [];
  for (const { path, bytes, executable } of entries) {
    chunks.push(
      tarHeader(path, bytes.length, executable),
      bytes,
      Buffer.alloc((BLOCK - (bytes.length % BLOCK)) % BLOCK),
    );
  }
  chunks.push(Buffer.alloc(BLOCK * 2));
  return Buffer.concat(chunks);
}

/**
 * Wrap bytes in a gzip stream made of stored deflate blocks. Header mtime 0,
 * XFL 0, OS 255 (unknown); trailer is CRC-32 and ISIZE.
 *
 * @param {Buffer} bytes
 * @returns {Buffer}
 */
export function gzipStored(bytes) {
  const parts = [Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0, 0, 0, 0, 0x00, 0xff])];
  let offset = 0;
  do {
    const length = Math.min(MAX_STORED_BLOCK, bytes.length - offset);
    const final = offset + length >= bytes.length;
    const header = Buffer.alloc(5);
    header.writeUInt8(final ? 1 : 0, 0);
    header.writeUInt16LE(length, 1);
    header.writeUInt16LE(length ^ 0xffff, 3);
    parts.push(header, bytes.subarray(offset, offset + length));
    offset += length;
  } while (offset < bytes.length);
  const trailer = Buffer.alloc(8);
  trailer.writeUInt32LE(crc32(bytes), 0);
  trailer.writeUInt32LE(bytes.length >>> 0, 4);
  parts.push(trailer);
  return Buffer.concat(parts);
}

/**
 * Build the package from the tracked tree.
 *
 * @param {string} repoRoot
 * @param {{ packageDir?: string }=} options
 * @returns {Promise<{
 *   version: string,
 *   files: Array<{ digest: string, path: string, size: number }>,
 *   contents: Map<string, Buffer>,
 *   archiveBytes: Buffer,
 *   digest: string,
 *   size: number,
 * }>}
 */
export async function buildSkillPackage(repoRoot, options = {}) {
  const packageDir = options.packageDir ?? SKILL_PACKAGE_DIR;
  const listed = listPackageFiles(repoRoot, packageDir);
  const entries = [];
  for (const { path, mode } of listed) {
    entries.push({
      path,
      bytes: await readFile(join(repoRoot, packageDir, path)),
      executable: mode === MODE_EXECUTABLE,
    });
  }
  const versionEntry = entries.find((entry) => entry.path === 'VERSION');
  if (!versionEntry) throw new Error(`skill package: ${packageDir}/VERSION is not tracked`);
  const version = versionEntry.bytes.toString('utf8').trim();
  if (!SEMVER_RE.test(version)) {
    throw new Error(`skill package: ${packageDir}/VERSION must hold one SemVer line, got "${version}"`);
  }
  const archiveBytes = gzipStored(tarBytes(entries));
  return {
    version,
    files: entries.map(({ path, bytes }) => ({ digest: `sha256:${sha256Hex(bytes)}`, path, size: bytes.length })),
    contents: new Map(entries.map(({ path, bytes }) => [path, bytes])),
    archiveBytes,
    digest: `sha256:${sha256Hex(archiveBytes)}`,
    size: archiveBytes.length,
  };
}

/**
 * Write the package's three outputs under dist/ after emptying their
 * directories, because builds do not wipe dist/ and an earlier version's files
 * must not survive a local rebuild.
 *
 * @param {Awaited<ReturnType<typeof buildSkillPackage>>} pkg
 * @param {string} distDir
 */
export async function emitSkillPackage(pkg, distDir) {
  const wellKnown = join(distDir, SKILL_PACKAGE_PATH);
  const privateDir = join(distDir, PRIVATE_SKILL_DIR);
  await rm(wellKnown, { recursive: true, force: true });
  await rm(join(distDir, '_internal/skill'), { recursive: true, force: true });
  await mkdir(wellKnown, { recursive: true });
  await writeFile(join(distDir, skillArchivePath(pkg.version)), pkg.archiveBytes);
  await writeFile(join(distDir, SKILL_VERSION_POINTER_PATH), `${pkg.version}\n`);
  for (const [path, bytes] of pkg.contents) {
    const target = join(privateDir, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  }
}
