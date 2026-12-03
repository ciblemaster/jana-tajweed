import { describe, expect, it } from 'vitest';
import { LiveRecitation, RATE, type Ear, type LiveTextWord } from '../src/core/tajweed/live';

const TEXT: LiveTextWord[] = ['قُلۡ', 'هُوَ', 'ٱللَّهُ', 'أَحَدٌ', 'ٱللَّهُ', 'ٱلصَّمَدُ'].map((text) => ({ text, letters: [{ text }] }));
/** A tenth of a second of sound: a voice, or silence. */
const piece = (voice: boolean) => new Int16Array(RATE / 10).fill(voice ? 6000 : 0).map((v, i) => (i % 2 ? v : -v));
const flush = () => new Promise((r) => setTimeout(r, 0));

/** An ear that hears the next of these phrases each time a longer or new phrase is given to it. */
function earOf(answers: (pcm: Int16Array) => string | null): Ear & { asked: number[] } {
  const asked: number[] = [];
  return { asked, hear: async (pcm) => (asked.push(pcm.length), answers(pcm)) };
}

async function say(live: LiveRecitation, voiceTenths: number, quietTenths: number) {
  for (let i = 0; i < voiceTenths; i++) live.push(piece(true)), await flush();
  for (let i = 0; i < quietTenths; i++) live.push(piece(false)), await flush();
}

describe('Live recitation', () => {
  it('lights words up while a phrase is said, and settles them at the pause', async () => {
    const ear = earOf((pcm) => (pcm.length < RATE * 2.5 ? 'قل هو' : 'قل هو الرحمن احد'));
    const live = new LiveRecitation(TEXT, ear);
    await say(live, 15, 0);
    expect(live.state.words.slice(0, 2).map((w) => w.lit)).toEqual([true, true]);
    expect(live.state.words.some((w) => w.state)).toBe(false);
    await say(live, 15, 8);
    const s = await live.finish();
    expect(s.words.slice(0, 4).map((w) => w.state)).toEqual(['right', 'right', 'wrong', 'right']);
    expect(s.words[2].heard).toBe('الرحمن');
    expect(s.next).toBe(4);
    expect(s.words.some((w) => w.lit)).toBe(false);
  });

  it('carries on from the last word at the next phrase, and lets the child say words again', async () => {
    const phrases = ['قل هو الله', 'قل هو الله احد', 'الله الصمد'];
    let n = 0;
    const live = new LiveRecitation(TEXT, { hear: async () => phrases[n++] ?? '' });
    await say(live, 5, 8);
    await say(live, 5, 8);
    await say(live, 5, 8);
    const s = await live.finish();
    expect(s.words.map((w) => w.state)).toEqual(['right', 'right', 'right', 'right', 'right', 'right']);
  });

  it('asks nothing while nobody speaks, and says so when no listener answers', async () => {
    const quiet = earOf(() => '');
    const live = new LiveRecitation(TEXT, quiet);
    await say(live, 0, 30);
    expect(quiet.asked).toHaveLength(0);
    const deaf = new LiveRecitation(TEXT, { hear: async () => null });
    await say(deaf, 5, 8);
    expect((await deaf.finish()).failed).toBe(true);
  });
});
