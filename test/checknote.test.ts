import { describe, expect, it } from 'vitest';
import { checkNote } from '../src/tajweed/turns';

describe('what the child is told about the voice check of a verse', () => {
  it('says it is listening while the check runs', () => {
    expect(checkNote(true, 'checking')).toBe('checking');
  });

  it('says the check failed when voice feedback is on but no answer came, instead of saying nothing', () => {
    expect(checkNote(true, 'none')).toBe('failed');
  });

  it('says how to turn voice feedback on when it is off', () => {
    expect(checkNote(false, 'none')).toBe('askGrownUp');
    expect(checkNote(false, undefined)).toBe('askGrownUp');
  });

  it('says nothing extra once the verse was heard, or before a take was sent', () => {
    expect(checkNote(true, 'heard')).toBeNull();
    expect(checkNote(true, undefined)).toBeNull();
  });
});
