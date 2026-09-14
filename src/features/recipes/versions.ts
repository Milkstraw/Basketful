// Which version the detail screen shows (spec 4.6 "Switching", "Default
// view"). Pure.

export interface VersionRef {
  id: string;
  kind: 'original' | 'variant';
  scope: 'household' | 'user';
  scope_user_id: string | null;
}

/**
 * `?version=` wins without being saved, then the user's saved preference,
 * then their own user variant, then the household variant, then the
 * original. An id that is not one of this recipe's visible versions (a
 * deleted variant, a stale link) is skipped.
 */
export function pickVersion<V extends VersionRef>(
  versions: V[],
  {
    queryVersionId,
    prefVersionId,
    userId,
  }: {
    queryVersionId?: string | null;
    prefVersionId?: string | null;
    userId?: string | null;
  },
): V | undefined {
  const byId = (id: string | null | undefined) =>
    id ? versions.find((v) => v.id === id) : undefined;
  return (
    byId(queryVersionId) ??
    byId(prefVersionId) ??
    versions.find(
      (v) => v.kind === 'variant' && v.scope === 'user' && v.scope_user_id === userId,
    ) ??
    versions.find((v) => v.kind === 'variant' && v.scope === 'household') ??
    versions.find((v) => v.kind === 'original')
  );
}

/** Segment label: "Original", "Our version", "My version". */
export function versionLabel(version: VersionRef): string {
  if (version.kind === 'original') return 'Original';
  return version.scope === 'user' ? 'My version' : 'Our version';
}
