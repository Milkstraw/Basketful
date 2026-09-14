import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';
import { Slot } from 'radix-ui';

// Spec 12: pill button 52 px / 26 px radius, black fill, white 15/600 text.
// Secondary is a 52 px olive circle; top-bar buttons are 44 px white circles.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-pill text-button whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: 'bg-ink text-surface hover:bg-ink/85',
        olive: 'bg-olive text-surface hover:bg-olive-ink',
        surface: 'bg-surface text-ink shadow-hairline hover:bg-sand',
        ghost: 'text-ink hover:bg-sand',
        destructive: 'bg-danger/10 text-danger hover:bg-danger/20 focus-visible:ring-danger/30',
        link: 'text-ink underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-[52px] px-6',
        sm: 'h-10 px-4',
        icon: 'size-[52px] rounded-full',
        circle: 'size-11 rounded-full',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
