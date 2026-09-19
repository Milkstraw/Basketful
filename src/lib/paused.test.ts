import { expect, test } from 'vitest';
import { isProjectPaused } from './paused';

test('recognises the gateway status for a paused project', () => {
  expect(isProjectPaused({ status: 540 })).toBe(true);
  expect(isProjectPaused({ code: '540' })).toBe(true);
});

test('recognises the message, which is what survives postgrest-js', () => {
  // postgrest-js keeps status on the response and throws a PostgrestError
  // shape, so in practice the text is the signal that reaches us.
  expect(isProjectPaused({ message: 'Project is paused' })).toBe(true);
  expect(isProjectPaused({ message: 'PROJECT IS PAUSED.' })).toBe(true);
  expect(isProjectPaused({ details: 'the project is inactive' })).toBe(true);
  expect(isProjectPaused({ error_description: 'Project is paused' })).toBe(true);
});

test('leaves an ordinary failure to the normal error path', () => {
  // This screen replaces the whole app, so a false positive is the expensive
  // direction to be wrong in.
  expect(isProjectPaused({ status: 500, message: 'Internal Server Error' })).toBe(false);
  expect(isProjectPaused({ status: 0, code: '' })).toBe(false);
  expect(isProjectPaused({ message: 'JWT expired' })).toBe(false);
  expect(isProjectPaused({ message: 'row-level security policy' })).toBe(false);
  expect(isProjectPaused(new Error('Failed to fetch'))).toBe(false);
});

test('survives anything that is not an error object', () => {
  expect(isProjectPaused(null)).toBe(false);
  expect(isProjectPaused(undefined)).toBe(false);
  expect(isProjectPaused('Project is paused')).toBe(false);
  expect(isProjectPaused(540)).toBe(false);
});
