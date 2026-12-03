/**
 * Live recitation on real audio: the sheikh's and the children's recitation of Al-Ikhlas streamed to LiveRecitation
 * as a microphone would, with the speech service listening. Runs only with the service up, with live listening:
 *
 *   SPEECH_URL=http://127.0.0.1:8790 npx vitest run test/live-real.test.ts
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildTajweedTimeline, LiveRecitation, RATE, type CheckLetter, type Ear, type Heard, type LiveTextWord, type TajweedSurahSource } from '../src/core';
import source from '../src/tajweed/surah-data/112.json';

const SPEECH = process.env.SPEECH_URL;
const DIR = join(tmpdir(), 'jana-voice-real');
const timeline = buildTajweedTimeline(source as unknown as TajweedSurahSource);
const pass = (who: 'reciter' | 'children') => timeline.verses.filter((v) => v.pass === who);
const TEXT: LiveTextWord[] = pass('reciter').flatMap((v) => v.words.map((w) => {
  const letters = timeline.letters.slice(w.first, w.last + 1).map((l) => ({ text: l.text, rule: l.rule ?? null }));
  return { text: letters.map((l) => l.text).join(''), letters };
}));

function full(): string {
  const file = join(DIR, 'full-112.mp3');
  if (!existsSync(file)) {
    mkdirSync(DIR, { recursive: true });
    execFileSync('curl', ['-sfL', timeline.audioUrl, '-o', `${file}.part`]);
    renameSync(`${file}.part`, file);
  }
  return file;
}

/** Parts of the recording one after the other, a second of silence after each, as 16 kHz samples. */
function sound(parts: [number, number][], gap = 1): Int16Array {
  const cut = parts.map(([a, b], i) => `[0]atrim=${(a / 1000).toFixed(3)}:${(b / 1000).toFixed(3)},asetpts=N/SR/TB,apad=pad_dur=${gap}[p${i}]`).join(';');
  const out = execFileSync('ffmpeg', ['-v', 'error', '-i', full(), '-filter_complex', `${cut};${parts.map((_, i) => `[p${i}]`).join('')}concat=n=${parts.length}:v=0:a=1`, '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { maxBuffer: 1 << 26 });
  return new Int16Array(out.buffer.slice(out.byteOffset, out.byteOffset + (out.byteLength & ~1)));
}

const b64 = (pcm: Int16Array) => Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64');
const post = async (body: unknown) => {
  const res = await fetch(`${SPEECH}/hear`, { method: 'POST', body: JSON.stringify(body) });
  return res.ok ? ((await res.json()) as { text?: string; heard?: Heard[] }) : null;
};
const ear: Ear = {
  hear: async (pcm) => (await post({ audio: b64(pcm) }))?.text ?? null,
  align: async (letters: CheckLetter[], pcm) => (await post({ audio: b64(pcm), letters }))?.heard ?? null
};

/** Streams sound as a microphone would, a tenth of a second at a time, and gives the settled recitation. */
async function recite(pcm: Int16Array, withAlign = true) {
  const live = new LiveRecitation(TEXT, withAlign ? ear : { hear: ear.hear });
  for (let at = 0; at < pcm.length; at += RATE / 10) {
    live.push(pcm.subarray(at, at + RATE / 10));
    await new Promise((r) => setTimeout(r, 2));
  }
  return live.finish();
}
const states = (s: Awaited<ReturnType<typeof recite>>) => s.words.map((w) => w.state ?? '-');
const verseSpan = (who: 'reciter' | 'children', k: number): [number, number] => [pass(who)[k].words[0].startMs - 150, pass(who)[k].endMs];

describe.skipIf(!SPEECH)('Live recitation on real audio (Al-Ikhlas)', () => {
  it('finds every word of the sheikh right', async () => {
    const s = await recite(sound([0, 1, 2, 3].map((k) => verseSpan('reciter', k))));
    console.log('sheikh', states(s).join(' '), s.words.filter((w) => w.hold).length, 'holds');
    expect(s.next).toBe(TEXT.length);
    expect(states(s).every((x) => x === 'right')).toBe(true);
  }, 60_000);

  it('says which verse was skipped', async () => {
    const s = await recite(sound([0, 1, 3].map((k) => verseSpan('reciter', k))));
    console.log('skip v3', states(s).join(' '));
    expect(states(s).slice(6, 10)).toEqual(['missed', 'missed', 'missed', 'missed']);
    expect(states(s).filter((x) => x === 'right')).toHaveLength(TEXT.length - 4);
  }, 60_000);

  it('says which word was left out', async () => {
    const v = pass('reciter')[3];
    // وَلَمۡ يَكُن لَّهُۥ [كُفُوًا] أَحَدُۢ
    const pcm = new Int16Array([
      ...sound([0, 1, 2].map((k) => verseSpan('reciter', k))),
      ...sound([[v.words[0].startMs - 150, v.words[3].startMs]], 0),
      ...sound([[v.words[3].endMs, v.endMs]])
    ]);
    const s = await recite(pcm);
    console.log('no kufuwan', states(s).join(' '));
    expect(states(s)[13]).not.toBe('right');
    expect(states(s).filter((x) => x === 'right')).toHaveLength(TEXT.length - 1);
  }, 60_000);

  it('hears the children', async () => {
    const pcm = sound([0, 1, 2, 3].map((k) => verseSpan('children', k)));
    const s = await recite(pcm);
    console.log('children', states(s).join(' '));
    // A group of children reciting fast together is harder than one child: nearly every word must still be found.
    expect(states(s).filter((x) => x === 'right').length).toBeGreaterThanOrEqual(TEXT.length - 2);
    console.log('children, first listener alone', states(await recite(pcm, false)).join(' '));
  }, 60_000);
});
