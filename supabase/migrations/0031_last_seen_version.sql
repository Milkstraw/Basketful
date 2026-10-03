-- REL-02: the newest release whose notes this user has dismissed, so the
-- "What's new" card shows once per account rather than once per device.
-- Null means never recorded: the app then shows releases dated after the
-- account was created, so a new user gets no backlog.
-- Spec: docs/specs/REL-01-05-release-notes.md.
--
-- Read and written by its owner only, through the existing user_settings_all
-- policy (0001). A single-row, single-table write, so no RPC.
alter table public.user_settings add column last_seen_version text;
