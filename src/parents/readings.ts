import type { VerseCheck, VerseFix } from './requests';

/**
 * Every verse a child recites on their turn, kept on this device for the grown-ups' report: the newest take of each
 * verse and how the voice check heard it. The takes themselves are in IndexedDB (recordings.ts), under readingTakes().
 */

export interface Reading {
  surah: number;
  ayah: number;
  /** When the take was recorded: also tells a newer take of the same verse from this one. */
  at: number;
  /** How it was heard; null until the voice check could hear it. */
  check: VerseCheck | null;
}

/** The most verses kept per child: the oldest go first, with their takes. */
export const MAX_READINGS = 50;

const key = (childId: string) => `jana-readings:${childId}`;

/** Where a child's takes of a surah are kept in IndexedDB (the verse number is added to it). */
export const readingTakes = (childId: string, surah: number) => `reading:${childId}:${surah}`;

function read(childId: string): Reading[] {
  try {
    const all = JSON.parse(localStorage.getItem(key(childId)) ?? '[]') as Reading[];
    return Array.isArray(all) ? all : [];
  } catch {
    return [];
  }
}

function write(childId: string, all: Reading[]) {
  try {
    localStorage.setItem(key(childId), JSON.stringify(all));
  } catch {
    // Not kept without storage.
  }
}

/** A child's readings, newest first. */
export function listReadings(childId: string): Reading[] {
  return read(childId).sort((a, b) => b.at - a.at);
}

/**
 * A verse was recited: it replaces the take before of the same verse. Returns the readings that no longer fit, whose
 * takes should be let go.
 */
export function noteReading(childId: string, surah: number, ayah: number, check: VerseCheck | null, at = Date.now()): Reading[] {
  const others = listReadings(childId).filter((r) => r.surah !== surah || r.ayah !== ayah);
  const all = [{ surah, ayah, at, check }, ...others];
  write(childId, all.slice(0, MAX_READINGS));
  return all.slice(MAX_READINGS);
}

/** The check of a take, once heard. A newer take of the verse recorded meanwhile keeps its own. */
export function setReadingCheck(childId: string, surah: number, ayah: number, at: number, check: VerseCheck) {
  write(childId, listReadings(childId).map((r) => (r.surah === surah && r.ayah === ayah && r.at === at ? { ...r, check } : r)));
}

export function forgetReadings(childId: string): Reading[] {
  const all = listReadings(childId);
  try {
    localStorage.removeItem(key(childId));
  } catch {
    // Nothing kept.
  }
  return all;
}

export type Score = 'great' | 'almost' | 'practise' | 'unheard' | 'waiting';

/** The corrections of a check, most needed first, or its one tip when it was kept before corrections were listed. */
export function fixesOf(check: VerseCheck): VerseFix[] {
  if (check.fixes) return check.fixes;
  const { tip } = check;
  return tip.kind === 'great' || tip.kind === 'unheard' ? [] : tip.kind === 'say' ? [tip] : [{ ...tip, hum: false }];
}

/** How a verse went, simply: nothing to fix (or only a word nearly right), one thing, or more. */
export function verseScore(check: VerseCheck | null): Score {
  if (!check) return 'waiting';
  if (check.tip.kind === 'unheard') return 'unheard';
  const serious = fixesOf(check).filter((f) => f.kind !== 'almost').length;
  return serious === 0 ? 'great' : serious === 1 ? 'almost' : 'practise';
}

/** Stars for a score: three for great. */
export const STARS: Record<Score, number> = { great: 3, almost: 2, practise: 1, unheard: 0, waiting: 0 };

/** What a correction is about: the long sounds (madd), humming (ghunnah), or saying a word clearly. */
export type Area = 'madd' | 'hum' | 'clear';

export function areaOf(fix: VerseFix): Area {
  if (fix.kind === 'hold') return fix.hum ? 'hum' : 'madd';
  return 'clear';
}

export interface ReadingSummary {
  /** Verses heard by the voice check in the last seven days. */
  checked: number;
  /** Of those, the share that went great, 0 to 100. */
  greatPct: number;
  /** What came up most in their corrections; none when nothing did. */
  needs: Area | null;
}

const WEEK = 7 * 24 * 3600 * 1000;

export function readingSummary(readings: Reading[], now = Date.now()): ReadingSummary {
  const week = readings.filter((r) => r.check && r.check.tip.kind !== 'unheard' && now - r.at < WEEK);
  const great = week.filter((r) => verseScore(r.check) === 'great').length;
  const counts: Record<Area, number> = { madd: 0, hum: 0, clear: 0 };
  week.forEach((r) => fixesOf(r.check!).filter((f) => f.kind !== 'almost').forEach((f) => counts[areaOf(f)]++));
  const top = (Object.keys(counts) as Area[]).sort((a, b) => counts[b] - counts[a])[0];
  return {
    checked: week.length,
    greatPct: week.length ? Math.round((great / week.length) * 100) : 0,
    needs: counts[top] ? top : null
  };
}

/** The readings still waiting for the voice check, oldest first. */
export function unchecked(childId: string): Reading[] {
  return listReadings(childId)
    .filter((r) => !r.check)
    .reverse();
}
