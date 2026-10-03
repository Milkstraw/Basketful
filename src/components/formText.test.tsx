// #78: iOS zooms the page on focusing a field whose text is under 16 px and
// never zooms back out. These hold every text field in the app at 16 px, and
// keep the viewport and double-tap backstops in place.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { FORM_TEXT } from './formText';
import { Textarea } from './Textarea';
import { Input } from './ui/input';

afterEach(cleanup);

const root = join(__dirname, '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

test('the form text token is 1rem: 16 px, and still scaled by the system text size', () => {
  expect(read('src/index.css')).toMatch(/--text-input:\s*1rem;/);
  expect(FORM_TEXT).toBe('text-(length:--text-input)');
});

test('Input and Textarea use the 16 px token, and keep it when a caller adds a colour', () => {
  render(
    <>
      <Input aria-label="plain" />
      <Input aria-label="coloured" className="text-ink" />
      <Textarea aria-label="notes" />
      <Textarea aria-label="coloured notes" className="text-muted" />
    </>,
  );
  for (const name of ['plain', 'coloured', 'notes', 'coloured notes']) {
    const field = screen.getByRole('textbox', { name });
    expect(field.className.split(' ')).toContain(FORM_TEXT);
    expect(field.className).not.toMatch(/\btext-body\b/);
  }
});

test('the viewport stops auto-zoom without disabling zoom outright', () => {
  const viewport = read('index.html').match(/<meta\s+name="viewport"\s+content="([^"]+)"/)?.[1];
  expect(viewport).toContain('maximum-scale=1');
  expect(viewport).not.toContain('user-scalable=no');
});

test('the page turns off double-tap zoom', () => {
  expect(read('src/index.css')).toMatch(/html\s*\{[^}]*touch-action:\s*manipulation;/);
});

// --- Every field in the app, not just the shared components ---

function sources(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

/** Every opening tag of `tag` in `code`, braces balanced so `=>` doesn't end it. */
function openingTags(code: string, tag: string): string[] {
  const tags: string[] = [];
  const re = new RegExp(`<${tag}(?=[\\s>/])`, 'g');
  for (let match = re.exec(code); match; match = re.exec(code)) {
    let depth = 0;
    let end = match.index;
    for (; end < code.length; end++) {
      const ch = code[end];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      else if (ch === '>' && depth === 0) break;
    }
    tags.push(code.slice(match.index, end + 1));
  }
  return tags;
}

/** The tag's class list, with any same-file `const x = '...'` it names spelled out. */
function classesOf(tag: string, code: string): string {
  const attr = tag.match(/className=(\{[\s\S]*?\}(?=\s+\w+=|\s*\/?>)|"[^"]*")/)?.[1] ?? '';
  const expand = (text: string) =>
    text.replace(/\b([a-z_]\w*)\b/gi, (word) => {
      if (word === 'FORM_TEXT') return FORM_TEXT;
      const def = code.match(new RegExp(`const ${word} = ([\`'"])([^\`'"]*)\\1`));
      return def?.[2] ?? word;
    });
  // Twice: a class constant can itself name FORM_TEXT.
  return expand(expand(attr));
}

/** A text size under 16 px: the 15 px and smaller tokens, or an arbitrary px under 16. */
const SMALL_TEXT =
  /\btext-(body|meta|label|eyebrow|button|xs|sm|base)\b|\btext-\[(\d+(?:\.\d+)?)px\]/;
const smallText = (classes: string) => {
  const match = classes.match(SMALL_TEXT);
  return match ? !(match[2] && Number(match[2]) >= 16) : false;
};

const files = sources('src').map((path) => ({ path, code: read(path) }));

test('every native select, input and textarea uses the 16 px token', () => {
  const found: string[] = [];
  for (const { path, code } of files) {
    if (path.endsWith('components/ui/input.tsx') || path.endsWith('components/Textarea.tsx')) {
      continue;
    }
    for (const tag of ['select', 'input', 'textarea']) {
      for (const open of openingTags(code, tag)) {
        // Not text fields: no keyboard, nothing to zoom on.
        if (/type="(checkbox|radio|file|hidden|range|color)"/.test(open)) continue;
        found.push(path);
        expect(classesOf(open, code), `${path}: ${open}`).toContain(FORM_TEXT);
      }
    }
  }
  // The selects in Settings and the admin screen, at the least.
  expect(found.some((p) => p.includes('CatalogItemSheet'))).toBe(true);
  expect(found.some((p) => p.includes('AdminPage'))).toBe(true);
});

test('no Input or Textarea is shrunk below 16 px by its caller', () => {
  let count = 0;
  for (const { path, code } of files) {
    for (const tag of ['Input', 'Textarea']) {
      for (const open of openingTags(code, tag)) {
        count++;
        expect(smallText(classesOf(open, code)), `${path}: ${open}`).toBe(false);
      }
    }
  }
  expect(count).toBeGreaterThan(30);
});
