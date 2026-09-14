// Dev-only gallery for the P0-04 shadcn/ui restyle. Rendered on /_tokens.
import { useState } from 'react';
import { ArrowRight, MoreHorizontal, Plus, Search, ShoppingBasket } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function ComponentsGallery() {
  const [checked, setChecked] = useState(true);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button>
          Add to plan <ArrowRight />
        </Button>
        <Button variant="olive" size="icon" aria-label="Add">
          <Plus />
        </Button>
        <Button variant="surface" size="circle" aria-label="Search">
          <Search />
        </Button>
        <Button variant="ghost" size="sm">
          Cancel
        </Button>
        <Button variant="destructive" size="sm">
          Delete store
        </Button>
        <Button variant="link" size="sm">
          Undo
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge>default</Badge>
        <Badge variant="optional">optional</Badge>
        <Badge variant="pantry">
          <ShoppingBasket /> check pantry
        </Badge>
        <Badge variant="edited">edited</Badge>
        <Badge variant="auto">auto</Badge>
      </div>

      <label className="flex min-h-[52px] items-center gap-3 rounded-card bg-surface px-4">
        <Checkbox checked={checked} onCheckedChange={(v) => setChecked(v === true)} />
        <span className={`flex-1 text-row ${checked ? 'text-muted line-through' : ''}`}>
          Yellow onions
        </span>
        <span className="text-row font-semibold tabular-nums">2</span>
      </label>

      <Input placeholder="Search recipes" />

      <Tabs defaultValue="winco">
        <TabsList>
          <TabsTrigger value="winco">Winco</TabsTrigger>
          <TabsTrigger value="costco">Costco</TabsTrigger>
        </TabsList>
        <TabsContent value="winco">Winco list</TabsContent>
        <TabsContent value="costco">Costco list</TabsContent>
      </Tabs>

      <div className="flex flex-wrap items-center gap-3">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="surface" size="sm">
              Sheet
            </Button>
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Pick a day</SheetTitle>
              <SheetDescription>Slides up from the bottom on phones.</SheetDescription>
            </SheetHeader>
            <Skeleton className="h-[52px]" />
          </SheetContent>
        </Sheet>

        <Dialog>
          <DialogTrigger asChild>
            <Button variant="surface" size="sm">
              Dialog
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete our version?</DialogTitle>
              <DialogDescription>The original stays. This cannot be undone.</DialogDescription>
            </DialogHeader>
            <DialogFooter showCloseButton>
              <Button variant="destructive">Delete</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="surface" size="circle" aria-label="More">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Recipe</DropdownMenuLabel>
            <DropdownMenuItem>Edit</DropdownMenuItem>
            <DropdownMenuItem>Duplicate</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive">Archive</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="surface"
          size="sm"
          onClick={() =>
            toast('Removed Yellow onions', { action: { label: 'Undo', onClick: () => {} } })
          }
        >
          Toast
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <Skeleton className="h-[52px]" />
        <Skeleton className="h-[52px] w-3/4" />
      </div>
    </div>
  );
}
