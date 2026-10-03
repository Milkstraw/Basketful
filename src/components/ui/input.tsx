import * as React from 'react';
import { cn } from 'cn';
import { FORM_TEXT } from '@/components/formText';

// 48 px white pill; the blush quick-add variant is a className on top.
function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        FORM_TEXT,
        'h-12 w-full min-w-0 rounded-pill bg-surface px-4 transition-colors outline-none placeholder:text-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:ring-2 aria-invalid:ring-danger/40',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
