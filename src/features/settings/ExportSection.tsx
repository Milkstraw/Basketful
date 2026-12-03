// Spec 4.10 / P1-16, P3-06: "Export everything" and "Import from export" on
// the Settings screen. Supabase's free tier has no automated backups (spec
// 2), so this is the backup, and import is how it comes back.
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { toastError } from '@/components/toastError';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useHousehold } from '@/features/auth/AuthProvider';
import {
  ExportFormatError,
  importCounts,
  readExportArchive,
  type ExportArchive,
} from '@/lib/export';
import { planLimitMessage } from '@/lib/plan';
import { downloadExport, loadExport } from './exportData';
import { householdIsEmpty, importHousehold } from './importData';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function ExportSection() {
  const household = useHousehold();
  const householdId = household.data?.household_id;
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ExportArchive | null>(null);

  const exportAll = useMutation({
    mutationFn: async () => {
      const now = new Date();
      const loaded = await loadExport(householdId!, now);
      downloadExport(loaded, now);
      return loaded.file;
    },
    onSuccess: (file) => {
      const missing = file.missing_images?.length ?? 0;
      const message = `Exported ${count(file.counts.recipes ?? 0, 'recipe')} and ${count(file.counts.plans ?? 0, 'plan')}`;
      if (missing) {
        toast.warning(`${message}. Left out ${count(missing, 'photo')} that could not be read.`);
      } else {
        toast.success(message);
      }
    },
    onError: (error) => {
      toastError('E1711', 'Could not export. Try again.', error, { action: 'export' });
    },
  });

  const empty = useQuery({
    queryKey: ['household-empty', householdId],
    enabled: !!householdId,
    queryFn: () => householdIsEmpty(householdId!),
  });

  const importAll = useMutation({
    mutationFn: (archive: ExportArchive) => importHousehold(householdId!, archive),
    onSuccess: ({ counts, failedImages }) => {
      setPending(null);
      const message = `Imported ${count(counts.recipes ?? 0, 'recipe')} and ${count(counts.plans ?? 0, 'plan')}`;
      const notes = [
        failedImages && `${count(failedImages, 'photo')} could not be uploaded`,
        counts.skipped_tags && `${count(counts.skipped_tags, 'tag')} could not be matched`,
        counts.skipped_versions &&
          `${count(counts.skipped_versions, 'personal version')} of someone outside this household skipped`,
      ].filter(Boolean);
      if (notes.length) toast.warning(`${message}. ${notes.join('; ')}.`);
      else toast.success(message);
      // Everything changed.
      void queryClient.invalidateQueries();
    },
    onError: (error) => {
      const limit = planLimitMessage(error);
      toastError(
        'E1712',
        limit ? `${limit} Nothing was changed.` : 'Could not import. Nothing was changed.',
        error,
        { action: 'import' },
      );
    },
  });

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setPending(readExportArchive(new Uint8Array(await file.arrayBuffer())));
    } catch (error) {
      // The person's own file: its sentence says what is wrong, and nothing is reported.
      if (error instanceof ExportFormatError) toastError('E1713', error.message);
      else toastError('E1714', 'Could not read that file.', error, { action: 'read import file' });
    }
  };

  const canImport = !!householdId && empty.data === true && !importAll.isPending;
  const counts = pending && importCounts(pending);

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Backup</h2>
      <p className="text-row text-muted">
        Download every recipe with its versions, ingredients, tags, and photos, plus the ingredient
        catalog, stores, and plans, as one zip file.
      </p>
      <Button onClick={() => exportAll.mutate()} disabled={!householdId || exportAll.isPending}>
        <Download />
        {exportAll.isPending ? 'Exporting…' : 'Export everything'}
      </Button>
      <Button variant="surface" onClick={() => inputRef.current?.click()} disabled={!canImport}>
        <Upload />
        {importAll.isPending ? 'Importing…' : 'Import from export'}
      </Button>
      {empty.data === false && (
        <p className="text-row text-muted">
          Import only works in an empty household: no recipes, plans, or custom tags.
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".zip,.json,application/zip,application/json"
        className="hidden"
        aria-label="Import from export"
        onChange={onFile}
      />

      {pending && counts && (
        <Dialog open onOpenChange={(open) => !open && !importAll.isPending && setPending(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Import this export?</DialogTitle>
              <DialogDescription>
                {count(counts.recipes, 'recipe')}, {count(counts.plans, 'plan')},{' '}
                {count(counts.tags, 'custom tag')}, {count(counts.catalog, 'catalog item')}, and{' '}
                {count(counts.images, 'photo')}.
                {counts.stores > 0 &&
                  ` Its ${count(counts.stores, 'store')} replace the stores you have now.`}{' '}
                Catalog items with the same name take the export's values.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="surface"
                onClick={() => setPending(null)}
                disabled={importAll.isPending}
              >
                Cancel
              </Button>
              <Button onClick={() => importAll.mutate(pending)} disabled={importAll.isPending}>
                {importAll.isPending ? 'Importing…' : 'Import'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
