// #78: the text size of every field a thumb types into. iOS zooms the page on
// focusing any field whose text is under 16 px, and never zooms back out.
//
// `--text-input` is 1rem, so the system Text Size setting still scales it. The
// class names it as a length because `cn` reads a bare `text-<token>` as a
// colour and would drop it the moment a caller added `text-ink`.
export const FORM_TEXT = 'text-(length:--text-input)';
