import { expect, test, vi } from 'vitest';
import { saveErrorCode, saveErrorMessage } from './saveErrors';

vi.mock('./detailApi', () => ({ STALE_SAVE: 'BF409' }));

test('each SQLSTATE the RPC raises gets its own sentence', () => {
  const messages = ['BF409', '42501', '22023', 'P0002'].map((code) =>
    saveErrorMessage({ code, message: 'raw postgres text' }),
  );
  expect(new Set(messages).size).toBe(4);
  expect(messages.some((m) => m.includes('raw postgres'))).toBe(false);
  expect(messages[0]).toContain('Someone else saved');
  expect(messages[2]).toContain('ingredients');
});

test('an unmapped code shows its own message', () => {
  expect(saveErrorMessage({ code: '23505', message: 'duplicate key' })).toBe('duplicate key');
});

test('a non-object falls back to the generic line', () => {
  expect(saveErrorMessage('boom')).toBe('Could not save the recipe. Try again.');
  expect(saveErrorMessage(null)).toBe('Could not save the recipe. Try again.');
});

test('each SQLSTATE the RPC raises has its own code too (#115)', () => {
  const codes = ['BF409', '42501', '22023', 'P0002'].map((code) => saveErrorCode({ code }));
  expect(codes).toEqual(['E1201', 'E1202', 'E1203', 'E1204']);
  expect(saveErrorCode({ code: '23505' })).toBe('E1205');
  expect(saveErrorCode(null)).toBe('E1205');
});
