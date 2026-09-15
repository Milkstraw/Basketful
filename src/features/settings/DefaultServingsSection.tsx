// P3-02: default servings (spec 3 households.default_servings, 4.5 "the
// owner's household size"), household-wide.
import { Minus, Plus } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useHousehold } from '@/features/auth/AuthProvider';
import { usePlanDefaults } from '@/features/recipes/detailApi';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';

export function DefaultServingsSection() {
  const household = useHousehold();
  const defaults = usePlanDefaults(household.data?.household_id);
  const queryClient = useQueryClient();
  const current = defaults.data?.defaultServings;
  const save = useMutation({
    mutationFn: async (servings: number) => {
      const { error } = await supabase
        .from('households')
        .update({ default_servings: servings })
        .eq('id', household.data!.household_id);
      if (error) throw error;
    },
    onError: (error) => {
      reportError(error, { action: 'set default servings' });
      toast.error('Could not change default servings. Try again.');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['plan-defaults'] }),
  });
  const shown = save.isPending ? save.variables : current;
  const ready = !!household.data && !!defaults.data;

  const step = (delta: number) => {
    if (shown === undefined) return;
    const next = shown + delta;
    if (next < 1 || next > 20) return;
    save.mutate(next);
  };

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Default servings</h2>
      <p className="text-row text-muted">
        Used when adding a recipe to the week and generating the list.
      </p>
      <div className="flex items-center gap-3 self-start rounded-pill bg-bg-top px-2 py-1.5">
        <Button
          type="button"
          variant="surface"
          size="circle"
          aria-label="Fewer servings"
          disabled={!ready || shown === undefined || shown <= 1}
          onClick={() => step(-1)}
        >
          <Minus />
        </Button>
        <span className="w-8 text-center text-card-title tabular-nums" aria-live="polite">
          {shown ?? '—'}
        </span>
        <Button
          type="button"
          variant="surface"
          size="circle"
          aria-label="More servings"
          disabled={!ready || shown === undefined || shown >= 20}
          onClick={() => step(1)}
        >
          <Plus />
        </Button>
      </div>
    </section>
  );
}
