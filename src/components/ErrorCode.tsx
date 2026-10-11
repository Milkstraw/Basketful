// #115: the code under an error message. A tap copies "E1402 · 1.3.0" so it
// can be sent over; the code stays on screen to read either way.
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { errorCodeCopy, type ErrorCode as Code } from '@/lib/errorCodes';

/** cause: what an unforeseen failure threw, added to the copied text (never shown). */
export function ErrorCode({ code, cause }: { code: Code; cause?: unknown }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <button
      type="button"
      // 48 px: a tap target (CLAUDE.md), though it reads as a line of small text.
      className="-my-2 inline-flex min-h-12 items-center gap-1.5 text-meta text-muted"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(
            errorCodeCopy(code, import.meta.env.VITE_APP_VERSION, cause),
          );
          setCopy('copied');
        } catch {
          setCopy('failed');
        }
      }}
    >
      <Copy className="size-4" aria-hidden />
      Error code <span className="font-semibold tracking-wide text-ink">{code}</span>
      <span aria-live="polite">
        {copy === 'copied' ? '· Copied' : copy === 'failed' ? '· Copy failed' : ''}
      </span>
    </button>
  );
}
