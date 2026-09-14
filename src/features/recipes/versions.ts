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

export type SaveKind = 'original' | 'variant';

/**
 * The save buttons edit offers for the version being edited (spec 4.6):
 * "Update original" only for an unlocked original written by this user,
 * and always "Save as our version".
 */
export function saveKinds(
  version: VersionRef & { is_locked: boolean; created_by: string | null },
  userId: string | null | undefined,
): SaveKind[] {
  const ownManualOriginal =
    version.kind === 'original' && !version.is_locked && !!userId && version.created_by === userId;
  return ownManualOriginal ? ['original', 'variant'] : ['variant'];
}

/**
 * The variant a "Save as our version" writes over, if one exists: the
 * household variant in v1 (the RPC picks the scope from edit_scope). Its
 * updated_at is the stale-save guard.
 */
export function existingVariant<V extends VersionRef>(versions: V[]): V | undefined {
  return versions.find((v) => v.kind === 'variant' && v.scope === 'household');
}
