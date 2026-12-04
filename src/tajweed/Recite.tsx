import { ArrowLeft, EyeOff, Mic, RotateCcw, Square, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { LiveRecitation, toArabicDigits, type LiveState, type LiveTextWord } from '../core';
import { alignPhrase, hearPhrase, liveAvailable, voiceOn } from '../account/voice';
import { APP_TEXT as A } from '../core/appTexts';
import { ensureFonts, fontStack } from '../core/fonts';
import { fill, useLang, useText } from '../core/lang';
import { TAJWEED_TEXT as T } from '../core/texts';
import { openLiveMic, type LiveMic } from './liveMic';
import { AYAHS, DISPLAY_FONT, MUSHAF_FONT, SURAH, TIMELINE } from './rules';
import { gameUrl, surahInfo, surahName } from './surahs';
import './tajweed.css';

/** The surah as the child recites it: each verse once, with the sheikh's timing of each word to play it back. */
const VERSES = AYAHS.map((a) => TIMELINE.verses[a.first]);
const WORDS = VERSES.flatMap((v) => v.words.map((w) => ({ ...w, ayah: v.ayah })));
const TEXT: LiveTextWord[] = WORDS.map((w) => {
  const letters = TIMELINE.letters.slice(w.first, w.last + 1).map((l) => ({ text: l.text, rule: l.rule ?? null }));
  return { text: letters.map((l) => l.text).join(''), letters };
});
const EMPTY: LiveState = { words: TEXT.map(() => ({})), next: 0, voice: false, settling: 0, failed: false };
/** The most corrections listed at the end. */
const FIXES_SHOWN = 6;

type Phase = 'idle' | 'listening' | 'done';

/**
 * The child recites the surah alone and the app listens: each word turns green as it is said right, red when another
 * word was said, and is marked when it was skipped or a long sound was cut short. With the words hidden it is a test
 * of what the child knows by heart: the words appear as they are said.
 */
export default function Recite() {
  const tx = useText();
  const lang = useLang();
  const [phase, setPhase] = useState<Phase>('idle');
  const [live, setLive] = useState<LiveState>(EMPTY);
  const [hidden, setHidden] = useState(false);
  const [problem, setProblem] = useState<'off' | 'service' | 'mic' | null>(() => (voiceOn() ? null : 'off'));
  const [hearing, setHearing] = useState<number | null>(null);
  const session = useRef<LiveRecitation | null>(null);
  const mic = useRef<LiveMic | null>(null);
  const sheikh = useRef<HTMLAudioElement | null>(null);
  const info = surahInfo(SURAH);

  useEffect(() => {
    void ensureFonts([MUSHAF_FONT, DISPLAY_FONT]);
    if (voiceOn()) void liveAvailable().then((ok) => ok || setProblem('service'));
  }, []);

  useEffect(() => {
    document.title = `${tx(A.reciteMode)} · ${surahName(info, lang)}`;
  }, [tx, lang, info]);

  const stop = useCallback(async () => {
    mic.current?.stop();
    mic.current = null;
    const last = await session.current?.finish();
    if (last) setLive(last);
    setPhase('done');
  }, []);

  const start = useCallback(async () => {
    sheikh.current?.pause();
    setHearing(null);
    setLive(EMPTY);
    const recitation = new LiveRecitation(TEXT, { hear: hearPhrase, align: alignPhrase }, setLive);
    const opened = await openLiveMic((pcm) => recitation.push(pcm));
    if (!opened) return setProblem('mic');
    setProblem(null);
    session.current = recitation;
    mic.current = opened;
    setPhase('listening');
  }, []);

  // The last word is settled: the recitation is over without the child having to say so.
  useEffect(() => {
    if (phase === 'listening' && live.next >= TEXT.length && live.settling === 0) void stop();
  }, [phase, live, stop]);

  // Leaving the page closes the microphone.
  useEffect(() => () => {
    mic.current?.stop();
    sheikh.current?.pause();
  }, []);

  // The word being said stays in view in a long surah.
  useEffect(() => {
    if (phase === 'listening') document.querySelector('.rc-word.is-next')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [phase, live.next]);

  /** Plays the sheikh saying one word. */
  const hearWord = useCallback((at: number) => {
    const el = sheikh.current ?? new Audio(TIMELINE.audioUrl);
    sheikh.current = el;
    el.pause();
    if (hearing === at) return setHearing(null);
    const word = WORDS[at];
    el.currentTime = Math.max(0, word.startMs - 60) / 1000;
    el.ontimeupdate = () => {
      if (el.currentTime * 1000 < word.endMs + 100) return;
      el.pause();
      setHearing(null);
    };
    setHearing(at);
    void el.play().catch(() => setHearing(null));
  }, [hearing]);

  const fixes = useMemo(() => live.words.flatMap((w, at) => {
    const word = TEXT[at].text;
    if (w.state === 'wrong') return [{ at, text: fill(tx(A.tipSay), { word }) }];
    if (w.state === 'missed') return [{ at, text: fill(tx(A.fixMissed), { word }) }];
    if (w.hold) return [{ at, text: fill(tx(w.hold.hum ? A.fixHum : A.tipHold), { word, n: w.hold.counts }) }];
    return [];
  }), [live, tx]);
  const right = live.words.filter((w) => w.state === 'right').length;
  const perfect = phase === 'done' && right === TEXT.length && !fixes.length;

  let at = -1;
  return (
    <div className="tj rc-page" style={{ '--tj-display': fontStack(DISPLAY_FONT) } as CSSProperties}>
      <header className="tj-top">
        <a className="tj-btn tj-back" href={gameUrl()} aria-label={tx(T.backToMap)}><ArrowLeft size={24} strokeWidth={2.5} className="tj-flip" /></a>
        <div className="tj-heading">
          <h1>{surahName(info, lang)}<span className="tj-tag tj-tag-mode"><Mic size={14} strokeWidth={2.5} aria-hidden />{tx(A.reciteMode)}</span></h1>
          <p>{tx(A.trial)}</p>
        </div>
      </header>

      <section className="rc-board" lang="ar" dir="rtl" style={{ fontFamily: fontStack(MUSHAF_FONT) }} data-hidden={hidden && phase !== 'done' ? '' : undefined}>
        {VERSES.map((v) => (
          <p key={v.ayah} className="rc-verse">
            {v.words.map(() => {
              at++;
              const w = live.words[at];
              const shown = !hidden || phase === 'done' || !!w.state || !!w.lit;
              return (
                <span
                  key={at}
                  className={['rc-word', phase === 'listening' && at === live.next ? 'is-next' : '', shown ? '' : 'is-hidden'].join(' ')}
                  data-state={w.state ?? (w.lit ? 'lit' : undefined)}
                  data-hold={w.hold ? '' : undefined}
                >
                  {TEXT[at].text}
                </span>
              );
            })}
            <span className="rc-end" aria-hidden>{toArabicDigits(v.ayah)}</span>
          </p>
        ))}
      </section>

      <section className="rc-panel" aria-live="polite">
        {problem && <p className="tj-mic-off" role="alert">{tx(problem === 'off' ? A.reciteOff : problem === 'mic' ? T.micDenied : A.reciteNoService)}</p>}
        {phase === 'idle' && (
          <>
            <p className="rc-hint">{tx(A.reciteHint)}</p>
            <button className="tj-pill tj-toggle" aria-pressed={hidden} onClick={() => setHidden((h) => !h)}>
              <span className="tj-switch" aria-hidden /><EyeOff size={18} strokeWidth={2.5} aria-hidden />{tx(A.reciteHide)}
            </button>
            <button className="tj-pill tj-pill-go rc-go" onClick={() => void start()} disabled={problem === 'off' || problem === 'service'}>
              <Mic size={22} strokeWidth={2.5} aria-hidden />{tx(A.reciteStart)}
            </button>
          </>
        )}
        {phase === 'listening' && (
          <>
            <p className="rc-hint"><span className={live.voice ? 'rc-ear is-on' : 'rc-ear'} aria-hidden />{tx(live.failed ? A.reciteNoService : A.reciteListening)}</p>
            {fixes.length > 0 && <p className="rc-last" data-kind="fix">{fixes[fixes.length - 1].text}</p>}
            <button className="tj-pill rc-go" onClick={() => void stop()}><Square size={18} strokeWidth={0} fill="currentColor" aria-hidden />{tx(A.reciteStop)}</button>
          </>
        )}
        {phase === 'done' && (
          <>
            <h2 className="rc-score">{perfect ? tx(A.recitePerfect) : fill(tx(A.reciteScore), { right, all: TEXT.length })}</h2>
            {live.next < TEXT.length && <p className="rc-hint">{tx(A.reciteUnsaid)}</p>}
            {fixes.length > 0 && (
              <ul className="rc-fixes">
                {fixes.slice(0, FIXES_SHOWN).map((f) => (
                  <li key={f.at} data-state={live.words[f.at].state}>
                    <span>{f.text}</span>
                    <button className="tj-pill tj-hear" aria-pressed={hearing === f.at} onClick={() => hearWord(f.at)}><Volume2 size={18} strokeWidth={2.5} aria-hidden />{tx(A.hearWord)}</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="tj-done-actions">
              <button className="tj-pill tj-pill-go" onClick={() => { setPhase('idle'); setLive(EMPTY); }}><RotateCcw size={18} strokeWidth={2.5} aria-hidden />{tx(T.startAgain)}</button>
              <a className="tj-pill" href={gameUrl()}>{tx(T.backToMap)}</a>
            </div>
          </>
        )}
        <ul className="rc-key" aria-hidden>
          <li data-state="right">{tx(A.reciteKeyRight)}</li>
          <li data-state="wrong">{tx(A.reciteKeyWrong)}</li>
          <li data-state="missed">{tx(A.reciteKeyMissed)}</li>
          <li data-hold="">{tx(A.reciteKeyHold)}</li>
        </ul>
      </section>
    </div>
  );
}
