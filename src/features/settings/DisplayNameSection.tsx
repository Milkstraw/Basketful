// #70: Settings > Your name, the first section. The same form as the waiting
// screen and the one-time step in AuthGate.
import { toast } from 'sonner';
import { toastError } from '@/components/toastError';
import { NameForm } from '@/features/auth/NameForm';
import { useProfile } from '@/features/auth/profileApi';

export function DisplayNameSection() {
  const profile = useProfile();
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Your name</h2>
      {/* Mounted once the name has loaded, so the input starts from it. */}
      {!profile.isPending && (
        <NameForm
          initial={profile.data?.display_name ?? ''}
          onSaved={() => toast.success('Name saved')}
          // Reported by the MutationCache, under meta.errorCode (profileApi).
          onSaveError={() => toastError('E1104', 'Could not save your name. Try again.')}
        />
      )}
    </section>
  );
}
