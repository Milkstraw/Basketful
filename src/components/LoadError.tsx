// #115: the banner for something that could not be loaded, with its code and
// a Retry (spec 12: inline banner with retry).
import { Button } from '@/components/ui/button';
import { ErrorCode } from '@/components/ErrorCode';
import type { ErrorCode as Code } from '@/lib/errorCodes';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function LoadError({
  code,
  onRetry,
  className,
  children,
}: {
  code: Code;
  onRetry: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex items-center justify-between gap-3 rounded-card bg-surface p-4 text-row',
        className,
      )}
    >
      <div className="flex flex-col items-start">
        {children}
        <ErrorCode code={code} />
      </div>
      <Button size="sm" variant="surface" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
