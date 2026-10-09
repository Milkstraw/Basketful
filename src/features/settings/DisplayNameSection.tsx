// #70: Settings > Your name, the first section. The same form as the waiting
// screen and the one-time step in AuthGate.
import { toast } from 'sonner';
import { NameForm } from '@/features/auth/NameForm';
import { useProfile } from '@/features/auth/profileApi';

export function DisplayNameSection() {
  const profile = useProfile();
  const current = profile.data?.display_name ?? '';
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Your name</h2>
      {/* Keyed so the input picks up the saved name once it loads. */}
      <NameForm
        key={current}
        initial={current}
        onSaveError={() => toast.error('Could not save your name. Try again.')}
      />
    </section>
  );
}
