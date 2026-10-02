// REL-01: which release notes a user has not seen yet. Pure: the notes, the
// stored `last_seen_version` and the account's creation time go in, the
// releases to show and the value to store come out.

export interface Release {
  /** `major.minor.patch`, or `next` for work merged but not yet released. */
  version: string;
  /** `YYYY-MM-DD`; empty on `next`. */
  date: string;
  new: string[];
  fixed: string[];
}

type Semver = [number, number, number];

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function parseVersion(value: string | null | undefined): Semver | null {
  const match = value ? SEMVER.exec(value) : null;
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** Negative when `a` is older than `b`, positive when newer, 0 when equal. */
export function compareVersions(a: Semver, b: Semver): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** The released entries, newest first; `next` and anything unparseable dropped. */
export function releasedNotes(notes: readonly Release[]): Release[] {
  return notes.filter((release) => parseVersion(release.version));
}

/**
 * Releases to show, newest first. With a stored version, every release after
 * it up to the running one. Without one (a new account, or one from before
 * this existed), every release dated after the account was created - so a new
 * user gets no backlog and the first household gets 1.0.0.
 */
export function unseenReleases(
  notes: readonly Release[],
  current: string,
  lastSeen: string | null,
  accountCreatedAt: string,
): Release[] {
  const running = parseVersion(current);
  if (!running) return [];
  const seen = parseVersion(lastSeen);
  const joined = accountCreatedAt.slice(0, 10);
  return releasedNotes(notes).filter((release) => {
    const version = parseVersion(release.version)!;
    if (compareVersions(version, running) > 0) return false;
    if (seen) return compareVersions(version, seen) > 0;
    return release.date > joined;
  });
}

/**
 * Whether storing `current` moves `last_seen_version` forward. A stale build on
 * one device must never lower what a newer build on another already stored.
 */
export function shouldRecordSeen(current: string, lastSeen: string | null): boolean {
  const running = parseVersion(current);
  if (!running) return false;
  const seen = parseVersion(lastSeen);
  return !seen || compareVersions(running, seen) > 0;
}

/**
 * REL-04: whether `/version.json` names a different build from the one
 * running. Anything that is not the file we emit - an error page, a dev
 * server's HTML, a half-written deploy - reads as "no", as does a running
 * build of `dev`, which has no file to compare against.
 */
export function isDifferentBuild(running: string, versionFile: unknown): boolean {
  if (!running || running === 'dev') return false;
  if (typeof versionFile !== 'object' || versionFile === null) return false;
  const build = (versionFile as { build?: unknown }).build;
  return typeof build === 'string' && build !== '' && build !== 'dev' && build !== running;
}
