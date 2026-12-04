/**
 * The voice check on real audio: the sheikh's own recitation of Al-Ikhlas sent to the speech service, with a word cut
 * out, and silence. Runs only with the service up (see README, "Voice feedback"):
 *
 *   SPEECH_URL=http://127.0.0.1:8790 npx vitest run test/voice-real.test.ts
 *
 * Needs ffmpeg, and the internet once to fetch the recitation.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildTajweedTimeline, judgeRecitation, type CheckLetter, type Heard, type TajweedSurahSource } from '../src/core';
import source from '../src/tajweed/surah-data/112.json';

const SPEECH = process.env.SPEECH_URL;
const DIR = join(tmpdir(), 'jana-voice-real');
const timeline = buildTajweedTimeline(source as unknown as TajweedSurahSource);
const verses = timeline.verses.filter((v) => v.pass === 'reciter');

function lettersOf(v: (typeof verses)[number]): CheckLetter[] {
  return v.words.flatMap((w, word) => timeline.letters.slice(w.first, w.last + 1).map((l) => ({ text: l.text, rule: l.rule ?? null, word })));
}

const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args]);
const sec = (ms: number) => (ms / 1000).toFixed(3);

/** The sheikh's recitation of one verse, optionally with one word cut out. */
function clip(k: number, without?: number): string {
  const full = join(DIR, 'full-112.mp3');
  if (!existsSync(full)) {
    mkdirSync(DIR, { recursive: true });
    // Fetched to a side file first, so a broken download never stays in the cache.
    execFileSync('curl', ['-sfL', timeline.audioUrl, '-o', `${full}.part`]);
    renameSync(`${full}.part`, full);
  }
  const v = verses[k];
  const out = join(DIR, `v${k}${without === undefined ? '' : `-w${without}`}.wav`);
  if (without === undefined) ffmpeg('-ss', sec(v.startMs), '-to', sec(v.endMs), '-i', full, out);
  else {
    const w = v.words[without];
    ffmpeg('-i', full, '-filter_complex',
      `[0]atrim=${sec(v.startMs)}:${sec(w.startMs)},asetpts=N/SR/TB[a];[0]atrim=${sec(w.endMs)}:${sec(v.endMs)},asetpts=N/SR/TB[b];[a][b]concat=n=2:v=0:a=1`, out);
  }
  return out;
}

async function judge(k: number, file: string) {
  const letters = lettersOf(verses[k]);
  const res = await fetch(`${SPEECH}/align`, { method: 'POST', body: JSON.stringify({ letters, audio: readFileSync(file).toString('base64') }) });
  expect(res.ok, `speech service answered ${res.status}`).toBe(true);
  const { heard } = (await res.json()) as { heard: Heard[] };
  expect(heard).toHaveLength(letters.length);
  return judgeRecitation(letters, heard);
}

describe.skipIf(!SPEECH)('Voice check on real audio (Al-Ikhlas)', () => {
  it('hears every word of the sheikh clearly', async () => {
    for (const k of verses.keys()) expect((await judge(k, clip(k))).words.every((s) => s === 'good')).toBe(true);
  }, 120_000);

  // A short word left out (هُوَ in verse 1) can come back "almost" rather than "again": the aligner squeezes it into
  // the gap. Either way the child is asked to work on it.
  it('asks for a word the reciter left out', async () => {
    for (const k of verses.keys()) {
      const r = await judge(k, clip(k, 1));
      expect(r.words[1]).not.toBe('good');
      expect(r.fixes.some((f) => f.word === 1)).toBe(true);
    }
  }, 120_000);

  it('says it could not hear silence', async () => {
    const quiet = join(DIR, 'silence.wav');
    mkdirSync(DIR, { recursive: true });
    ffmpeg('-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '3', quiet);
    expect((await judge(0, quiet)).tip).toEqual({ kind: 'unheard' });
  }, 60_000);
});
