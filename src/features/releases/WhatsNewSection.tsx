// REL-03: the version in Settings, and every release's notes on demand, so the
// card after an update is never the only way to find them. Reading the
// history records nothing.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { releasedNotes } from '@/lib/releases';
import { RELEASE_NOTES } from './notes';
import { APP_VERSION } from './version';
import { WhatsNewSheet } from './WhatsNewSheet';

export function WhatsNewSection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">What&rsquo;s new</h2>
      <p className="text-row text-muted">Version {APP_VERSION}</p>
      <Button variant="surface" onClick={() => setOpen(true)} className="self-start">
        See what&rsquo;s new
      </Button>
      {open && (
        <WhatsNewSheet
          releases={releasedNotes(RELEASE_NOTES)}
          description="Every Basketful update, newest first."
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  );
}
