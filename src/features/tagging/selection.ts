// Tag picker state (spec 4.2 "Editing tags"). Pure: detected tag ids plus the
// user's taps in, recipe_tags rows and chip states out.

export type Override = 'user' | 'removed';
export type ChipState = 'off' | 'auto' | 'user';

export interface TagRow {
  tag_id: string;
  source: 'auto' | 'user';
  is_suppressed: boolean;
}

/** The rows to save: removing a detected tag keeps a suppressed row. */
export function tagRows(detected: string[], overrides: Record<string, Override>): TagRow[] {
  const rows = new Map<string, TagRow>();
  for (const id of detected) {
    rows.set(id, { tag_id: id, source: 'auto', is_suppressed: overrides[id] === 'removed' });
  }
  for (const [id, override] of Object.entries(overrides)) {
    if (override === 'user') rows.set(id, { tag_id: id, source: 'user', is_suppressed: false });
  }
  return [...rows.values()];
}

export function chipState(
  id: string,
  detected: string[],
  overrides: Record<string, Override>,
): ChipState {
  const override = overrides[id];
  if (override === 'user') return 'user';
  if (override === 'removed') return 'off';
  return detected.includes(id) ? 'auto' : 'off';
}

/**
 * One tap on a chip. Off -> added by the user. A detected tag -> removed
 * (suppressed), except an auto diet tag, whose first tap confirms it (spec:
 * "tap -> source='user'"). A user tag -> removed.
 */
export function toggleTag(
  id: string,
  isDiet: boolean,
  detected: string[],
  overrides: Record<string, Override>,
): Record<string, Override> {
  const state = chipState(id, detected, overrides);
  const next = { ...overrides };
  if (state === 'off') next[id] = 'user';
  else if (state === 'auto' && isDiet) next[id] = 'user';
  else if (detected.includes(id)) next[id] = 'removed';
  else delete next[id];
  return next;
}

/** Saved tag rows as picker overrides, for edit: user tags on, suppressed tags off. */
export function overridesFrom(rows: TagRow[]): Record<string, Override> {
  const overrides: Record<string, Override> = {};
  for (const row of rows) {
    if (row.is_suppressed) overrides[row.tag_id] = 'removed';
    else if (row.source === 'user') overrides[row.tag_id] = 'user';
  }
  return overrides;
}
