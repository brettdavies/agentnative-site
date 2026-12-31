// docker/score/container-user.sh against stubbed docker and setfacl on PATH:
// which host uid the scorer image's user writes as, and what is granted to it.

import { beforeEach, describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const SCRIPT = join(REPO_ROOT, 'docker/score/container-user.sh');
const ROOTLESS = '[name=seccomp,profile=builtin name=rootless name=cgroupns]';
const ROOTFUL = '[name=seccomp,profile=builtin name=cgroupns]';
const { uid, username } = userInfo();

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'container-user-'));
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'out'));
});

function stub(name: string, body: string): void {
  writeFileSync(join(dir, 'bin', name), `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(join(dir, 'bin', name), 0o755);
}

function run(
  daemon: string,
  command: string,
  socket = '',
): { status: number | null; stdout: string; stderr: string; acl: string[] } {
  stub('docker', `[ "$1" = info ] && echo '${daemon}' || echo "$DOCKER_SOCKET"`);
  stub('getent', `[ "$2" = 1000 ] && echo 'neighbour:x:1000:1000::/home/neighbour:/bin/sh' || exit 2`);
  stub('setfacl', `echo "$*" >>"${dir}/acl"`);
  const proc = Bun.spawnSync(['bash', '-c', `set -euo pipefail; source "${SCRIPT}"; ${command}`], {
    env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, DOCKER_SOCKET: socket },
  });
  const log = join(dir, 'acl');
  const acl = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  return { status: proc.exitCode, stdout: proc.stdout.toString().trim(), stderr: proc.stderr.toString(), acl };
}

describe('container_host_uid', () => {
  const subuid = (text: string) => {
    writeFileSync(join(dir, 'subuid'), text);
    return `container_host_uid "${dir}/subuid"`;
  };

  test('a rootful daemon keeps the image uid', () => {
    expect(run(ROOTFUL, subuid(`${username}:165536:65536\n`)).stdout).toBe('1000');
  });

  test('a rootless daemon maps it into the subordinate range, listed by name or by uid', () => {
    expect(run(ROOTLESS, subuid(`someone-else:100000:65536\n${username}:165536:65536\n`)).stdout).toBe('166535');
    expect(run(ROOTLESS, subuid(`${uid}:300000:65536\n`)).stdout).toBe('300999');
  });

  test('a rootless daemon that is not running is known by its socket', () => {
    const command = subuid(`${username}:165536:65536\n`);
    expect(run('', command, 'unix:///run/user/1001/docker.sock').stdout).toBe('166535');
    expect(run('', command, 'unix:///var/run/docker.sock').stdout).toBe('1000');
  });

  test('a rootless daemon with no range for the account fails and says so', () => {
    const result = run(ROOTLESS, subuid('someone-else:100000:65536\n'));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`has no range for ${username}`);
  });
});

describe('grant_container_write', () => {
  const grant = (hostUid: number) => `container_host_uid() { echo ${hostUid}; }; grant_container_write "${dir}/out"`;

  test('changes nothing when the container writes as the account', () => {
    expect(run(ROOTFUL, grant(uid))).toMatchObject({ status: 0, acl: [] });
  });

  test('refuses to grant another account on the host', () => {
    const { status, stderr, acl } = run(ROOTFUL, `id() { echo 1001; }; grant_container_write "${dir}/out"`);
    expect(status).toBe(1);
    expect(stderr).toContain('is the account neighbour');
    expect(acl).toEqual([]);
  });

  test('grants the container on every entry and both users on new files', () => {
    writeFileSync(join(dir, 'out', 'card.json'), '{}');
    const { status, acl } = run(ROOTLESS, grant(166535));
    expect(status).toBe(0);
    expect(acl).toHaveLength(2);
    expect(acl[0]).toStartWith('-m u:166535:rwX ');
    expect(acl[0]).toContain(join(dir, 'out', 'card.json'));
    expect(acl[1]).toBe(`-d -m u:166535:rwX,u:${uid}:rwX ${join(dir, 'out')}`);
  });
});
