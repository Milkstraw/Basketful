// P2-11: the per-user metric display setting (spec 4.7, 6). The list converts at
// display time, so stored quantities never change; the one exception is an import
// of a page that prints both systems, where this picks which amount is kept.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useHousehold, useSession } from '@/features/auth/AuthProvider';
import { usePlanDefaults } from '@/features/recipes/detailApi';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';
import type { UnitSystem } from '@/lib/units';
import { cn } from '@/lib/utils';

const OPTIONS: [UnitSystem, string][] = [
  ['us', 'US'],
  ['metric', 'Metric'],
];

export function UnitsSection() {
  const session = useSession();
  const household = useHousehold();
  const defaults = usePlanDefaults(household.data?.household_id);
  const queryClient = useQueryClient();
  const current = defaults.data?.unitSystem;
  const save = useMutation({
    mutationFn: async (unitSystem: UnitSystem) => {
      const { error } = await supabase
        .from('user_settings')
        .upsert({ user_id: session!.user.id, unit_system: unitSystem }, { onConflict: 'user_id' });
      if (error) throw error;
    },
    onError: (error) => {
      reportError(error, { action: 'set unit system' });
      toast.error('Could not change units. Try again.');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['plan-defaults'] }),
  });
  const shown = save.isPending ? save.variables : current;

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Units</h2>
      <p className="text-row text-muted">
        How amounts on the grocery list read for you. Recipes keep their own units, except that a
        page printing both metric and US is imported in the units you pick here.
      </p>
      <div
        role="radiogroup"
        aria-label="Units"
        className="flex gap-1.5 self-start rounded-full bg-bg-top p-[5px]"
      >
        {OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={shown === value}
            disabled={!session || !defaults.data}
            onClick={() => value !== shown && save.mutate(value)}
            className={cn(
              'min-h-12 rounded-full px-[18px] text-[14px] font-medium',
              shown === value ? 'bg-ink text-surface' : 'text-muted',
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
