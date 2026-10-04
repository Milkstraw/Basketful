// P3-02: edit one ingredient_catalog row (spec 3, 4.7 "alias → canonical →
// aisle → store → purchase unit and size"). Local overrides, null/undefined
// until touched; the parent remounts this (key={item?.id}, same pattern as
// ShoppingPage's ItemSheet) whenever the open item changes, so these never
// need resetting from an effect.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { DEFAULT_AISLE_ORDER } from '@/features/plans/shop';
import type { CatalogItem, CatalogItemEdits } from './catalogApi';
import type { Store } from './storesApi';
import { FORM_TEXT } from '@/components/formText';

export function CatalogItemSheet({
  item,
  stores,
  saving,
  onClose,
  onSave,
}: {
  item: CatalogItem | null;
  stores: Store[];
  saving: boolean;
  onClose: () => void;
  onSave: (edits: CatalogItemEdits) => void;
}) {
  const [aliases, setAliases] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [isStaple, setIsStaple] = useState<boolean | null>(null);
  const [isLiquid, setIsLiquid] = useState<boolean | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [purchaseUnit, setPurchaseUnit] = useState<string | null>(null);
  const [purchaseSize, setPurchaseSize] = useState<string | null>(null);

  if (!item) return null;

  const aliasesValue = aliases ?? item.aliases.join(', ');
  const categoryValue = category ?? item.category;
  const isStapleValue = isStaple ?? item.is_staple;
  const isLiquidValue = isLiquid ?? item.is_liquid;
  const storeIdValue = storeId ?? item.store_id ?? '';
  const purchaseUnitValue = purchaseUnit ?? item.purchase_unit ?? '';
  const purchaseSizeValue = purchaseSize ?? item.purchase_size?.toString() ?? '';

  const save = () =>
    onSave({
      aliases: aliasesValue
        .split(',')
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean),
      category: categoryValue,
      is_staple: isStapleValue,
      is_liquid: isLiquidValue,
      store_id: storeIdValue || null,
      purchase_unit: purchaseUnitValue.trim() || null,
      purchase_size: purchaseSizeValue.trim() ? Number(purchaseSizeValue) : null,
    });

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="max-h-[90dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>{item.canonical_name}</SheetTitle>
          <SheetDescription>Aliases, aisle, store, and purchase unit</SheetDescription>
        </SheetHeader>

        <label className="flex flex-col gap-1.5">
          <span className="text-label font-semibold tracking-[0.6px] text-muted uppercase">
            Aliases
          </span>
          <Input
            placeholder="e.g. yellow onion, sweet onion"
            value={aliasesValue}
            onChange={(e) => setAliases(e.target.value)}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label font-semibold tracking-[0.6px] text-muted uppercase">
            Aisle
          </span>
          <select
            className={`h-12 rounded-pill bg-bg-top px-4 ${FORM_TEXT} text-ink`}
            value={categoryValue}
            onChange={(e) => setCategory(e.target.value)}
          >
            {DEFAULT_AISLE_ORDER.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label font-semibold tracking-[0.6px] text-muted uppercase">
            Store
          </span>
          <select
            className={`h-12 rounded-pill bg-bg-top px-4 ${FORM_TEXT} text-ink`}
            value={storeIdValue}
            onChange={(e) => setStoreId(e.target.value)}
          >
            <option value="">Household default</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-label font-semibold tracking-[0.6px] text-muted uppercase">
              Purchase unit
            </span>
            <Input
              placeholder="e.g. quart"
              value={purchaseUnitValue}
              onChange={(e) => setPurchaseUnit(e.target.value)}
            />
          </label>
          <label className="flex w-24 flex-col gap-1.5">
            <span className="text-label font-semibold tracking-[0.6px] text-muted uppercase">
              Size
            </span>
            <Input
              type="number"
              min="0"
              step="any"
              placeholder="1"
              value={purchaseSizeValue}
              onChange={(e) => setPurchaseSize(e.target.value)}
            />
          </label>
        </div>

        <label className="flex min-h-12 items-center gap-3">
          <Checkbox
            checked={isStapleValue}
            onCheckedChange={(checked) => setIsStaple(checked === true)}
          />
          <span className="text-row text-ink">Staple — always keep on the list</span>
        </label>

        <label className="flex min-h-12 items-center gap-3">
          <Checkbox
            checked={isLiquidValue}
            onCheckedChange={(checked) => setIsLiquid(checked === true)}
          />
          <span className="text-row text-ink">
            Liquid — a bare oz means fluid ounces, from the next list
          </span>
        </label>

        <SheetFooter>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
