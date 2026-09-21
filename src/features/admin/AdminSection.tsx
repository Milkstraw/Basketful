// P7-05: the Settings row that leads to /admin (spec 14, "Where it lives").
// It renders nothing at all for anyone else, which is a convenience and not a
// boundary: the RPCs behind /admin refuse a non-admin whether or not they ever
// saw this row.
import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { usePlatformAdmin } from './adminApi';

export function AdminSection() {
  const admin = usePlatformAdmin();
  if (admin.data !== true) return null;
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Admin</h2>
      <p className="text-row text-muted">
        Approve accounts, place people in households, and move recipes between them.
      </p>
      <Button asChild variant="surface" className="self-start">
        <Link to="/admin">
          <ShieldCheck /> Open the admin portal
        </Link>
      </Button>
    </section>
  );
}
