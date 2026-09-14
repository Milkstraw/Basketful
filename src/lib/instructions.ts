// Instruction textarea -> recipe_versions.instructions (spec 4.3). Pure.
// One step per line; a line ending with ":" is a section header; a blank line
// ends a named section.

export interface Step {
  section?: string;
  text: string;
}

const NUMBERING = /^\s*(?:step\s*\d+\s*[:.)-]?|\d+\s*[.)]|[-*•])\s*/i;

export function parseInstructions(text: string): Step[] {
  const steps: Step[] = [];
  let section: string | undefined;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      section = undefined;
      continue;
    }
    if (line.endsWith(':')) {
      section = line.slice(0, -1).trim() || undefined;
      continue;
    }
    const stepText = line.replace(NUMBERING, '').trim();
    if (!stepText) continue;
    steps.push(section ? { section, text: stepText } : { text: stepText });
  }
  return steps;
}

/** The inverse, for prefilling the edit form. */
export function formatInstructions(steps: Step[]): string {
  const lines: string[] = [];
  let section: string | undefined;
  for (const step of steps) {
    if (step.section !== section) {
      if (lines.length) lines.push('');
      if (step.section) lines.push(`${step.section}:`);
      section = step.section;
    }
    lines.push(step.text);
  }
  return lines.join('\n');
}
