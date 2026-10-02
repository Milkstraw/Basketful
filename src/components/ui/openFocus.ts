// #97: a sheet or dialog opens with focus on itself, not on its first field.
//
// Radix moves focus to the first focusable element when a dialog opens. When
// that is a text field, iOS raises the keyboard over a sheet that was mostly
// opened for something else (an item's aisle, the library filters). Focusing
// the content instead keeps focus inside, so a screen reader still announces
// the title and Tab still walks the fields, with no keyboard until a field is
// tapped.
//
// A sheet whose only job is typing opts back in with `autoFocus` on its field:
// React focuses it while mounting, and Radix leaves focus alone when it is
// already inside, so this handler never runs for it.

/** An `onOpenAutoFocus` that focuses the content itself, after the caller's own handler. */
export function focusContentOnOpen(onOpenAutoFocus?: (event: Event) => void) {
  return (event: Event) => {
    onOpenAutoFocus?.(event);
    if (event.defaultPrevented) return;
    event.preventDefault();
    if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
  };
}
