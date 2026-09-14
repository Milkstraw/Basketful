import { Toaster as Sonner, type ToasterProps } from 'sonner';
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from 'lucide-react';

// Spec 12 "Undo": background failures and undoable actions show a 5-second toast.
// ponytail: theme is fixed light until dark mode lands; then pass it from settings.
const Toaster = (props: ToasterProps) => (
  <Sonner
    theme="light"
    position="bottom-center"
    duration={5000}
    icons={{
      success: <CircleCheckIcon className="size-4" />,
      info: <InfoIcon className="size-4" />,
      warning: <TriangleAlertIcon className="size-4" />,
      error: <OctagonXIcon className="size-4" />,
      loading: <Loader2Icon className="size-4 animate-spin" />,
    }}
    style={
      {
        '--normal-bg': 'var(--color-surface)',
        '--normal-text': 'var(--color-ink)',
        '--normal-border': 'transparent',
        '--border-radius': 'var(--radius-tab)',
        fontFamily: 'var(--font-sans)',
      } as React.CSSProperties
    }
    toastOptions={{ classNames: { toast: 'shadow-nav' } }}
    {...props}
  />
);

export { Toaster };
