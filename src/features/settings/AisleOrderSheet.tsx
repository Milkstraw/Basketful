// P3-02: per-store aisle order (spec 4.8 "edit each store's order in
// Settings to match its layout"). Up/down buttons, same idea as store
// reorder — no need for a drag library here.
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { swapAisle } from './stores';
import { useSetAisleOrder, type Store } from './storesApi';

export function AisleOrderSheet({
  store,
  householdId,
  onClose,
}: {
  store: Store | null;
  householdId: string | undefined;
  onClose: () => void;
}) {
  const setAisleOrder = useSetAisleOrder(householdId);

  if (!store) return null;

  const move = (index: number, direction: 'up' | 'down') => {
    setAisleOrder.mutate({
      id: store.id,
      aisleOrder: swapAisle(store.aisle_order, index, direction),
    });
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="max-h-[90dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>{store.name} aisle order</SheetTitle>
          <SheetDescription>Match the order you walk the store.</SheetDescription>
        </SheetHeader>
        <ol className="flex flex-col gap-1.5">
          {store.aisle_order.map((aisle, index) => (
            <li
              key={aisle}
              className="flex min-h-12 items-center justify-between gap-2 rounded-tab bg-bg-top px-4"
            >
              <span className="text-row text-ink">{aisle}</span>
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="circle"
                  aria-label={`Move ${aisle} up`}
                  disabled={index === 0}
                  onClick={() => move(index, 'up')}
                >
                  <ChevronUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="circle"
                  aria-label={`Move ${aisle} down`}
                  disabled={index === store.aisle_order.length - 1}
                  onClick={() => move(index, 'down')}
                >
                  <ChevronDown />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      </SheetContent>
    </Sheet>
  );
}
