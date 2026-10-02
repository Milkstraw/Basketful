// REL-03: after sign-in, the releases this account has not seen, once. Closing
// the sheet by any route records the running version, so the card shows on
// no other device either. A new account has nothing unseen and is recorded
// silently, which is what starts it counting from here.
import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/features/auth/AuthProvider';
import { shouldRecordSeen, unseenReleases } from '@/lib/releases';
import { useLastSeenVersion, useRecordSeenVersion } from './api';
import { RELEASE_NOTES } from './notes';
import { APP_VERSION } from './version';
import { WhatsNewSheet } from './WhatsNewSheet';

export function WhatsNewGate() {
  const user = useSession()?.user;
  const lastSeen = useLastSeenVersion(user?.id);
  const record = useRecordSeenVersion(user?.id);
  const [dismissed, setDismissed] = useState(false);
  const recorded = useRef(false);

  const ready = !!user && lastSeen.isSuccess;
  const unseen = ready
    ? unseenReleases(RELEASE_NOTES, APP_VERSION, lastSeen.data, user.created_at)
    : [];
  const canRecord = ready && shouldRecordSeen(APP_VERSION, lastSeen.data);

  const markSeen = () => {
    if (!canRecord || recorded.current) return;
    recorded.current = true;
    record.mutate(APP_VERSION);
  };

  // Nothing to show but a version to record: a new account, or a release with
  // no notes this user would have been shown (dated before they joined).
  useEffect(() => {
    if (ready && unseen.length === 0) markSeen();
  });

  if (dismissed || unseen.length === 0) return null;

  return (
    <WhatsNewSheet
      releases={unseen}
      description={
        unseen.length === 1
          ? `Basketful has been updated to version ${APP_VERSION}.`
          : `Basketful has been updated to version ${APP_VERSION}. Here is everything since you last looked.`
      }
      onClose={() => {
        setDismissed(true);
        markSeen();
      }}
    />
  );
}
