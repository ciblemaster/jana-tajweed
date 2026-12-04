/**
 * Following a recitation live: from the words a speech recogniser has heard so far, which words of the text were said
 * right, which were said wrong, which were skipped, and where the reader is now. It only compares words, so it is the
 * same for a child reading from the page and for one reciting from memory with the text hidden.
 *
 * It knows nothing of the recogniser: any one that gives the words heard so far, in order, will do.
 */

export type FollowState = 'right' | 'wrong' | 'missed';

export interface FollowedWord {
  state: FollowState;
  /** What was heard in its place, for a word said wrong. */
  heard?: string;
}

export interface Followed {
  /** One for each word of the text the reader has passed, in order. */
  words: FollowedWord[];
  /** The word to say next, as a position in the text; the length of the text when it is finished. */
  next: number;
  /** Words heard that are not in the text here (a word said twice, a word added). */
  extra: number;
}

// Vowel marks, Quranic stop and recitation marks, the dagger alef and the tatweel.
const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ]/g;

/** A word without its marks, with the letters that are written in several ways made one. */
export function plainWord(word: string): string {
  return word
    .replace(MARKS, '')
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^ء-ي]/g, '');
}

/** The words of what a recogniser heard. */
export function heardWords(transcript: string): string[] {
  return transcript.split(/\s+/).map(plainWord).filter(Boolean);
}

const noHamza = (plain: string) => plain.replace(/ء/g, '');

/**
 * The ways a word of the mushaf may be spelled by a recogniser. The mushaf writes some long vowels as a small alef
 * above the line (ٱلرَّحۡمَٰنِ, مَٰلِكِ) where everyday spelling sometimes has a letter (مالك) and sometimes none (الرحمن).
 */
export function wordForms(word: string): string[] {
  const forms = [plainWord(word), plainWord(word.replace(/\u0670/g, 'ا'))].map(noHamza);
  return forms[0] === forms[1] ? [forms[0]] : forms;
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/**
 * Whether a word heard is the word of the text. A recogniser spells loosely, so a long word may differ by one letter;
 * a short one must be the same, or صَلِّ and صَلَّى, قُلۡ and قَالَ would pass for each other.
 */
export function sameWord(forms: string[], heard: string): boolean {
  const b = noHamza(heard);
  return forms.some((a) => a.length > 0 && (a === b || (Math.min(a.length, b.length) >= 5 && distance(a, b) <= 1)));
}

/**
 * Lines the words heard up with the text. Every word heard is placed: on the word of the text it is (right), on a
 * word it is not (wrong), or beside the text (extra). Words of the text passed over with nothing heard are missed.
 * The reader may stop anywhere: the text after the last word placed is simply not reached yet.
 *
 * `partial` says the last word heard may still be growing (a recogniser's guess while the reader speaks): if it is
 * not right yet, it is left out rather than called wrong.
 */
export function follow(text: string[], heard: string[], partial = false): Followed {
  const expected = text.map(wordForms);
  let said = heard;
  const n = expected.length;
  const place = (h: string[]) => {
    const m = h.length;
    // cost[i][j]: the fewest mistakes placing the first i words heard on the first j words of the text.
    const cost: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let j = 1; j <= n; j++) cost[0][j] = j;
    for (let i = 1; i <= m; i++) {
      cost[i][0] = i;
      for (let j = 1; j <= n; j++) {
        cost[i][j] = Math.min(
          cost[i - 1][j - 1] + (sameWord(expected[j - 1], h[i - 1]) ? 0 : 1),
          cost[i - 1][j] + 1,
          cost[i][j - 1] + 1
        );
      }
    }
    return cost;
  };

  let cost = place(said);
  if (partial && said.length) {
    // A last word that is still a guess counts only once it is a word of the text where the reader is.
    const before = place(said.slice(0, -1));
    const best = (c: number[][]) => Math.min(...c[c.length - 1]);
    if (best(cost) > best(before)) {
      said = said.slice(0, -1);
      cost = before;
    }
  }

  const m = said.length;
  // Where the reader is: the place with the fewest mistakes. With nothing heard that is the start.
  // When two places are as good, a last word that is a word of the text stays on it (a word said twice); any other
  // counts as the next word said wrong.
  let end = 0;
  for (let j = 1; j <= n; j++) {
    const onMatch = end > 0 && m > 0 && sameWord(expected[end - 1], said[m - 1]);
    if (cost[m][j] < cost[m][end] || (cost[m][j] === cost[m][end] && !onMatch)) end = j;
  }

  const words: FollowedWord[] = new Array(end);
  let extra = 0;
  let [i, j] = [m, end];
  while (i > 0 || j > 0) {
    const match = i > 0 && j > 0 && sameWord(expected[j - 1], said[i - 1]);
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + (match ? 0 : 1)) {
      words[j - 1] = match ? { state: 'right' } : { state: 'wrong', heard: said[i - 1] };
      i--;
      j--;
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + 1) {
      extra++;
      i--;
    } else {
      words[j - 1] = { state: 'missed' };
      j--;
    }
  }
  return { words, next: end, extra };
}
