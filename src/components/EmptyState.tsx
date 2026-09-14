// Spec 12 "Empty": an icon, one sentence, one primary action.
import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  children,
  action,
}: {
  icon: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-card bg-surface px-6 py-12 text-center">
      <div className="text-muted [&_svg]:size-8">{icon}</div>
      <p className="max-w-[28ch] text-row text-muted">{children}</p>
      {action}
    </div>
  );
}
