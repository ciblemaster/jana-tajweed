import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  forgetReadings, listReadings, MAX_READINGS, noteReading, readingSummary, setReadingCheck, unchecked, verseScore
} from '../src/parents/readings';
import type { VerseCheck, VerseFix } from '../src/parents/requests';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size; }
  };
}

const checked = (ayah: number, fixes: VerseFix[], tip: VerseCheck['tip'] = { kind: 'great' }): VerseCheck => ({
  ayah, words: ['a', 'b', 'c'], states: ['good', 'good', 'good'], tip, fixes
});

const DAY = 24 * 3600 * 1000;

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));

describe('the readings a grown-up sees', () => {
  it('keeps the newest take of each verse, newest first, apart for each child', () => {
    noteReading('a', 112, 1, null, 1000);
    noteReading('a', 112, 2, null, 2000);
    noteReading('a', 112, 1, null, 3000);
    noteReading('b', 113, 1, null, 2500);
    expect(listReadings('a').map((r) => [r.ayah, r.at])).toEqual([[1, 3000], [2, 2000]]);
    expect(listReadings('b')).toHaveLength(1);
  });

  it('drops the oldest verses past the limit, and says which, so their takes go too', () => {
    for (let i = 1; i <= MAX_READINGS; i++) noteReading('a', 2, i, null, i);
    const dropped = noteReading('a', 3, 1, null, 1000);
    expect(dropped.map((r) => r.ayah)).toEqual([1]);
    expect(listReadings('a')).toHaveLength(MAX_READINGS);
    expect(listReadings('a')[0].surah).toBe(3);
  });

  it('gives a check only to the take it heard, not to a newer one of the same verse', () => {
    noteReading('a', 112, 1, null, 1000);
    noteReading('a', 112, 1, null, 2000);
    setReadingCheck('a', 112, 1, 1000, checked(1, []));
    expect(listReadings('a')[0].check).toBeNull();
    setReadingCheck('a', 112, 1, 2000, checked(1, []));
    expect(listReadings('a')[0].check).not.toBeNull();
  });

  it('lists the takes still waiting for the voice check, oldest first', () => {
    noteReading('a', 112, 1, null, 1000);
    noteReading('a', 112, 2, checked(2, []), 2000);
    noteReading('a', 112, 3, null, 3000);
    expect(unchecked('a').map((r) => r.ayah)).toEqual([1, 3]);
  });

  it('scores a verse: great with nothing to fix or a word nearly right, almost with one fix, practise with more', () => {
    expect(verseScore(null)).toBe('waiting');
    expect(verseScore(checked(1, [], { kind: 'unheard' }))).toBe('unheard');
    expect(verseScore(checked(1, []))).toBe('great');
    expect(verseScore(checked(1, [{ kind: 'almost', word: 0 }]))).toBe('great');
    expect(verseScore(checked(1, [{ kind: 'say', word: 0 }]))).toBe('almost');
    expect(verseScore(checked(1, [{ kind: 'say', word: 0 }, { kind: 'hold', word: 1, counts: 4, hum: false }]))).toBe('practise');
  });

  it('sums up the week: verses checked, the share that went great, and what needs the most work', () => {
    const now = 30 * DAY;
    noteReading('a', 1, 1, checked(1, []), now - DAY);
    noteReading('a', 1, 2, checked(2, [{ kind: 'hold', word: 0, counts: 2, hum: true }]), now - DAY);
    noteReading('a', 1, 3, checked(3, [{ kind: 'hold', word: 0, counts: 2, hum: true }, { kind: 'say', word: 1 }]), now - 2 * DAY);
    noteReading('a', 1, 4, checked(4, [], { kind: 'unheard' }), now - DAY);
    noteReading('a', 1, 5, checked(5, [{ kind: 'say', word: 0 }]), now - 10 * DAY); // last week
    noteReading('a', 1, 6, null, now - DAY);
    expect(readingSummary(listReadings('a'), now)).toEqual({ checked: 3, greatPct: 33, needs: 'hum' });
    expect(readingSummary([], now)).toEqual({ checked: 0, greatPct: 0, needs: null });
  });

  it('forgets a removed child’s readings and hands them back so their takes can go', () => {
    noteReading('a', 112, 1, null, 1000);
    expect(forgetReadings('a')).toHaveLength(1);
    expect(listReadings('a')).toEqual([]);
  });
});
