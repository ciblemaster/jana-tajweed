import { describe, expect, it } from 'vitest';
import { turnDue } from '../src/tajweed/turns';

describe("the child's turn after a verse", () => {
  it('comes after every verse with "My turn" on', () => {
    expect(turnDue(true, null, 2)).toBe(true);
  });

  it('does not come with "My turn" off', () => {
    expect(turnDue(false, null, 2)).toBe(false);
  });

  it('comes after the verse practised from the corrections, even with "My turn" off', () => {
    expect(turnDue(false, 2, 2)).toBe(true);
  });

  it('does not come after another verse while practising', () => {
    expect(turnDue(false, 1, 2)).toBe(false);
  });
});
