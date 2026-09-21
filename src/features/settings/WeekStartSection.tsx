// P3-02: week start day (spec 3 user_settings.week_start_dow, 4.5 "Week
// start day comes from user_settings.week_start_dow"). Same upsert pattern
// as UnitsSection.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useHousehold, useSession } from '@/features/auth/AuthProvider';
import { usePlanDefaults } from '@/features/recipes/detailApi';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function WeekStartSection() {
  const session = useSession();
  const household = useHousehold();
  const defaults = usePlanDefaults(household.data?.household_id);
  const queryClient = useQueryClient();
  const current = defaults.data?.weekStartDow;
  const save = useMutation({
    // An RPC, not an upsert: the household's plans are keyed by the week start
    // date they were made under, so changing the day without moving them shows
    // an empty week and leaves the plan stranded on the old grid. The function
    // saves the setting and slides the plans across in one transaction.
    // Spec: docs/specs/FIX-week-start-dow-shifts-plans.md.
    mutationFn: async (dow: number) => {
      const { error } = await supabase.rpc('set_week_start_dow', { p_dow: dow });
      if (error) throw error;
    },
    onError: (error) => {
      reportError(error, { action: 'set week start' });
      toast.error('Could not change the week start. Try again.');
    },
    // 'plans' as well as the defaults: their week_start has just moved, so
    // every cached plan query is keyed to a date that no longer holds it.
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ['plan-defaults'] });
      await queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
  });
  const shown = save.isPending ? save.variables : current;

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Week starts on</h2>
      <div role="radiogroup" aria-label="Week start day" className="flex flex-wrap gap-1.5">
        {DAYS.map((label, dow) => (
          <button
            key={dow}
            type="button"
            role="radio"
            aria-checked={shown === dow}
            disabled={!session || !defaults.data}
            onClick={() => dow !== shown && save.mutate(dow)}
            className={cn(
              'min-h-12 min-w-12 rounded-full px-3.5 text-[14px] font-medium',
              shown === dow ? 'bg-ink text-surface' : 'bg-bg-top text-ink',
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
