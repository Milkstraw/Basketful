import * as React from 'react';
import { cn } from 'cn';
import { FORM_TEXT } from './formText';

// Multi-line sibling of ui/input: white, 20 px radius, same focus ring.
export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        FORM_TEXT,
        'min-h-32 w-full rounded-tab bg-surface px-4 py-3 outline-none placeholder:text-muted focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
      {...props}
    />
  );
}
