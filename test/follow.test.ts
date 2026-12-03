import { describe, expect, it } from 'vitest';
import { follow, heardWords, plainWord, sameWord, wordForms } from '../src/core/tajweed/follow';
import { buildTajweedTimeline, type TajweedSurahSource } from '../src/core';
import fatiha from '../src/tajweed/surah-data/1.json';
import ikhlas from '../src/tajweed/surah-data/112.json';

/** The words of a surah as the mushaf writes them. */
function wordsOf(source: unknown): string[] {
  const t = buildTajweedTimeline(source as TajweedSurahSource);
  return t.verses.filter((v) => v.pass === 'reciter').flatMap((v) => v.words.map((w) => t.letters.slice(w.first, w.last + 1).map((l) => l.text).join('')));
}
const IKHLAS = wordsOf(ikhlas);
const states = (text: string[], said: string, partial = false) => follow(text, heardWords(said), partial).words.map((w) => w.state);

describe('Following a recitation live', () => {
  it('reads the mushaf spelling and everyday spelling as the same words', () => {
    expect(plainWord('ٱلرَّحۡمَٰنِ')).toBe('الرحمن');
    expect(sameWord(wordForms('ٱلۡعَٰلَمِينَ'), plainWord('العالمين'))).toBe(true);
    expect(sameWord(wordForms('قُلۡ'), plainWord('قال'))).toBe(false);
    const said = 'بسم الله الرحمان الرحيم الحمد لله رب العالمين الرحمن الرحيم مالك يوم الدين اياك نعبد واياك نستعين اهدنا الصراط المستقيم صراط الذين انعمت عليهم غير المغضوب عليهم ولا الضالين';
    const text = wordsOf(fatiha);
    const r = follow(text, heardWords(said));
    expect(r.next).toBe(text.length);
    expect(r.words.every((w) => w.state === 'right')).toBe(true);
  });

  it('follows the reader word by word', () => {
    expect(follow(IKHLAS, []).next).toBe(0);
    expect(follow(IKHLAS, heardWords('قل هو')).next).toBe(2);
    expect(states(IKHLAS, 'قل هو الله')).toEqual(['right', 'right', 'right']);
  });

  it('marks a word said wrong, with what was heard', () => {
    const r = follow(IKHLAS, heardWords('قل هو الرحمن احد'));
    expect(r.words.map((w) => w.state)).toEqual(['right', 'right', 'wrong', 'right']);
    expect(r.words[2].heard).toBe('الرحمن');
  });

  it('marks words skipped, as soon as a later word is heard', () => {
    expect(states(IKHLAS, 'قل هو الله احد لم يلد ولم يولد')).toEqual(['right', 'right', 'right', 'right', 'missed', 'missed', 'right', 'right', 'right', 'right']);
  });

  it('does not mind a word said twice', () => {
    const r = follow(IKHLAS, heardWords('قل قل هو هو الله'));
    expect(r.words.map((w) => w.state)).toEqual(['right', 'right', 'right']);
    expect(r.extra).toBe(2);
  });

  it('waits for a word still being said before calling it wrong', () => {
    expect(states(IKHLAS, 'قل هو ال', true)).toEqual(['right', 'right']);
    expect(states(IKHLAS, 'قل هو ال')).toEqual(['right', 'right', 'wrong']);
    expect(states(IKHLAS, 'قل هو الله', true)).toEqual(['right', 'right', 'right']);
  });
});
