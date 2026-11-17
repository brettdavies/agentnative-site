// The one owner of the hosted skill package's served paths and media type.
// The Worker (headers), the build (archive emit, the record's source.url), and
// the discovery index all name the same two files, so the strings live here.
// Only bare-string constants and pure functions over strings, so the Worker,
// the client, and the Bun build can all import it.

export const SKILL_NAME = 'agent-native-cli';
export const SKILL_PACKAGE_PATH = `/.well-known/agent-skills/${SKILL_NAME}`;
export const SKILL_VERSION_POINTER_PATH = `${SKILL_PACKAGE_PATH}/VERSION`;
export const SKILL_ARCHIVE_MEDIA_TYPE = 'application/gzip';

const ARCHIVE_SUFFIX = '.tar.gz';

export function skillArchivePath(version: string): string {
  return `${SKILL_PACKAGE_PATH}/${version}${ARCHIVE_SUFFIX}`;
}

export function isSkillArchivePath(pathname: string): boolean {
  return pathname.startsWith(`${SKILL_PACKAGE_PATH}/`) && pathname.endsWith(ARCHIVE_SUFFIX);
}

export function isSkillVersionPointerPath(pathname: string): boolean {
  return pathname === SKILL_VERSION_POINTER_PATH;
}
