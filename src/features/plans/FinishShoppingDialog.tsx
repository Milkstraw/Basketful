// P2-10 / #133 "Finish shopping", on the shopping list: marks the week done and
// can roll unbought items into next week. Cooking is closed out separately, by
// "Everything's cooked" on the plan.
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { reportError } from '@/lib/report';
import { useFinishPlan } from './api';

export function FinishShoppingDialog({
  planId,
  open,
  onOpenChange,
}: {
  planId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const finishPlan = useFinishPlan();
  const finish = (rollOver: boolean) =>
    finishPlan.mutate(
      { planId, rollOver },
      {
        onSuccess: (nextPlanId) => {
          onOpenChange(false);
          toast.success(
            nextPlanId ? 'Done. Unbought items moved to next week' : 'Shopping is done',
          );
        },
        onError: (error) => {
          reportError(error, { action: 'finish plan' });
          toast.error('Could not finish shopping. Try again.');
        },
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Finish shopping?</DialogTitle>
          <DialogDescription>
            Items not checked or skipped can move to next week&apos;s list, at the same store.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="surface" onClick={() => finish(false)} disabled={finishPlan.isPending}>
            Just finish
          </Button>
          <Button onClick={() => finish(true)} disabled={finishPlan.isPending}>
            Move to next week
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
