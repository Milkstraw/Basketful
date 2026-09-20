import { vi } from 'vitest';

// The suites hardcode dates in the week of 2026-09-13 ("this week") and
// 2026-09-20 ("next week"). Without a pinned clock they read the real date and
// start failing the moment the real week turns over -- which is what happened
// in CI at 2026-09-20T03:05Z. Spec: docs/specs/FIX-test-clock.md.
//
// Only Date is faked. Faking setTimeout and friends too would change the
// animation, debounce and realtime suites, which is a bigger blast radius than
// the bug deserves.
vi.useFakeTimers({ toFake: ['Date'] });

// Midday Tuesday: inside the week of Sep 13, far from a day boundary in any
// timezone, and not sitting on the week edge where an off-by-one would pass by
// luck.
vi.setSystemTime(new Date('2026-09-15T12:00:00Z'));
