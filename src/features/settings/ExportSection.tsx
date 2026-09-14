// Spec 4.10 / P1-16: "Export everything" on the Settings screen. Supabase's
// free tier has no automated backups (spec 2), so this is the backup.
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useHousehold } from '@/features/auth/AuthProvider';
import { reportError } from '@/lib/report';
import { downloadExport, loadExport } from './exportData';

export function ExportSection() {
  const household = useHousehold();
  const exportAll = useMutation({
    mutationFn: async () => {
      const now = new Date();
      const file = await loadExport(household.data!.household_id, now);
      downloadExport(file, now);
      return file;
    },
    onSuccess: (file) => {
      const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
      toast.success(
        `Exported ${count(file.counts.recipes ?? 0, 'recipe')} and ${count(file.counts.plans ?? 0, 'plan')}`,
      );
    },
    onError: (error) => {
      reportError(error, { action: 'export' });
      toast.error('Could not export. Try again.');
    },
  });

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Backup</h2>
      <p className="text-row text-muted">
        Download every recipe with its versions, ingredients, and tags, plus the ingredient catalog,
        stores, and plans, as one JSON file. Photos are not included yet.
      </p>
      <Button onClick={() => exportAll.mutate()} disabled={!household.data || exportAll.isPending}>
        <Download />
        {exportAll.isPending ? 'Exporting…' : 'Export everything'}
      </Button>
    </section>
  );
}
