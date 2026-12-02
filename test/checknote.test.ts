import { describe, expect, it } from 'vitest';
import { checkNote, recordFromStart } from '../src/tajweed/turns';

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

describe('the microphone when a surah opens', () => {
  it('starts on when a grown-up allowed recording any time and turned voice feedback on', () => {
    expect(recordFromStart(true, false, true)).toBe(true);
  });

  it('starts on for a reading a grown-up asked for', () => {
    expect(recordFromStart(true, true, false)).toBe(true);
  });

  it('stays off when recording is allowed but nothing would hear it', () => {
    expect(recordFromStart(true, false, false)).toBe(false);
  });

  it('stays off when recording is not allowed', () => {
    expect(recordFromStart(false, false, true)).toBe(false);
  });
});
