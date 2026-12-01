import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { buildTajweedTimeline, isHum, judgeRecitation, type CheckLetter, type TajweedTimeline, type VoiceResult } from '../core';
import { loadSurah } from './surahs';
import { checkRecitation, checkRecitationWhy, type VoiceProblem } from '../account/voice';
import { APP_TEXT as A } from '../core/appTexts';
import { fontStack } from '../core/fonts';
import { fill, useText, type L } from '../core/lang';
import type { VerseCheck } from '../parents/requests';
import { MUSHAF_FONT } from './theme';

/** The sheikh's recitation of a verse as the aligner is given it, with each word's text to show. */
export function verseForCheck(timeline: TajweedTimeline, verseIndex: number): { letters: CheckLetter[]; words: string[] } {
  const verse = timeline.verses[verseIndex];
  const letters: CheckLetter[] = [];
  const words = verse.words.map((w, wi) => {
    const own = timeline.letters.slice(w.first, w.last + 1);
    own.forEach((l) => letters.push({ text: l.text, rule: l.rule ?? null, word: wi }));
    return own.map((l) => l.text).join('');
  });
  return { letters, words };
}

/** Sends a recorded verse to be heard and judged. Null when the voice check could not hear it (no service, no network). */
export async function checkVerse(timeline: TajweedTimeline, verseIndex: number, ayah: number, take: Blob): Promise<VerseCheck | null> {
  const check = await checkVerseWhy(timeline, verseIndex, ayah, take);
  return 'problem' in check ? null : check;
}

/** As checkVerse, with why the verse could not be heard. */
export async function checkVerseWhy(timeline: TajweedTimeline, verseIndex: number, ayah: number, take: Blob): Promise<VerseCheck | { problem: VoiceProblem }> {
  const { letters, words } = verseForCheck(timeline, verseIndex);
  const heard = await checkRecitationWhy(letters, take);
  if (!Array.isArray(heard)) return { problem: heard };
  const { words: states, tip, fixes } = judgeRecitation(letters, heard);
  return {
    ayah,
    words,
    states,
    tip: tip.kind === 'hold' ? { kind: 'hold', word: tip.word, counts: tip.counts } : tip,
    fixes: fixes.map((f) => (f.kind === 'hold' ? { kind: 'hold', word: f.word, counts: f.counts, hum: isHum(f.rule) } : f))
  };
}

/** What the child is told when a recorded verse could not be checked. */
export function problemText(problem: VoiceProblem): L {
  return { signed_out: A.whySignedOut, turned_off: A.whyTurnedOff, unavailable: A.whyUnavailable, bad_audio: A.tipUnheard, busy: A.whyBusy, failed: A.voiceFailed }[problem];
}

/** Each word green, orange or grey, and the one tip. */
export function VoiceResultView({ words, states, tip }: Pick<VerseCheck, 'words' | 'states' | 'tip'>) {
  const tx = useText();
  return (
    <>
      <p className="tj-voice-words" lang="ar" dir="rtl" style={{ fontFamily: fontStack(MUSHAF_FONT) }}>
        {words.map((w, i) => <span key={i} data-state={states[i]}>{w}</span>)}
      </p>
      <p className="tj-voice-tip">
        {tip.kind === 'great' ? tx(A.tipGreat) : tip.kind === 'unheard' ? tx(A.tipUnheard) : tip.kind === 'say' ? fill(tx(A.tipSay), { word: words[tip.word] }) : fill(tx(A.tipHold), { word: words[tip.word], n: tip.counts })}
      </p>
    </>
  );
}

/**
 * "Check my reading": sends the child's take of a verse, then shows each word green, orange or grey, and one tip.
 * Shown only when a grown-up turned voice feedback on for this device.
 */
export function VoiceCheck({ timeline, verseIndex, takeUrl }: { timeline: TajweedTimeline; verseIndex: number; takeUrl: string }) {
  const tx = useText();
  const [state, setState] = useState<'idle' | 'checking' | 'failed'>('idle');
  const [result, setResult] = useState<VoiceResult | null>(null);
  const { letters, words } = verseForCheck(timeline, verseIndex);

  const check = async () => {
    setState('checking');
    const blob = await fetch(takeUrl).then((r) => r.blob()).catch(() => null);
    const heard = blob ? await checkRecitation(letters, blob) : null;
    if (!heard) return setState('failed');
    setResult(judgeRecitation(letters, heard));
    setState('idle');
  };

  return (
    <div className="tj-voice" aria-live="polite">
      {result ? (
        <VoiceResultView words={words} states={result.words} tip={result.tip} />
      ) : (
        <button className="tj-pill" onClick={() => void check()} disabled={state === 'checking'}>
          <Sparkles size={18} strokeWidth={2.5} aria-hidden />{tx(state === 'checking' ? A.checking : A.checkMe)}<small className="tj-trial">{tx(A.trial)}</small>
        </button>
      )}
      {state === 'failed' && <p className="tj-voice-tip" role="alert">{tx(A.voiceFailed)}</p>}
    </div>
  );
}

const timelines = new Map<number, Promise<TajweedTimeline>>();

/** Checks a verse recorded earlier, from the surah's own data: for takes kept while the voice check was away. */
export async function checkStoredVerse(surah: number, ayah: number, take: Blob): Promise<VerseCheck | null> {
  if (!timelines.has(surah)) timelines.set(surah, loadSurah(surah, null).then(buildTajweedTimeline));
  const timeline = await timelines.get(surah)!.catch(() => null);
  const verseIndex = timeline ? timeline.verses.findIndex((v) => v.ayah === ayah) : -1;
  return timeline && verseIndex >= 0 ? checkVerse(timeline, verseIndex, ayah, take) : null;
}
