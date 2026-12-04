import { Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { voiceOn } from '../account/voice';
import { APP_TEXT as A } from '../core/appTexts';
import { fontStack } from '../core/fonts';
import { fill, useLang, useText } from '../core/lang';
import type { Profile } from '../profiles/store';
import { fixText } from '../tajweed/Corrections';
import { surahInfo, surahName } from '../tajweed/surahs';
import { MUSHAF_FONT } from '../tajweed/theme';
import { TakeButton } from './KidRecordings';
import { recheckReadings } from './recheck';
import { fixesOf, listReadings, readingSummary, readingTakes, STARS, verseScore, type Area, type Reading, type Score } from './readings';

/** The verses shown before "Show all". */
const FIRST = 8;

const AREA_TEXT: Record<Area, typeof A.areaMadd> = { madd: A.areaMadd, hum: A.areaHum, clear: A.areaClear };
const SCORE_TEXT: Record<Score, typeof A.scoreGreat> = { great: A.scoreGreat, almost: A.scoreAlmost, practise: A.scorePractise, unheard: A.scoreUnheard, waiting: A.notChecked };

/** On the grown-ups' page, for one child: how the verses they recited were heard, newest first, with a summary. */
export function KidReadings({ kid }: { kid: Profile }) {
  const tx = useText();
  const [readings, setReadings] = useState(() => listReadings(kid.id));
  const [all, setAll] = useState(false);

  // Takes kept while the voice check could not answer are heard now, when it can.
  useEffect(() => {
    let live = true;
    void recheckReadings(kid.id).then((heard) => live && heard && setReadings(listReadings(kid.id)));
    return () => {
      live = false;
    };
  }, [kid.id]);

  const summary = readingSummary(readings);
  const shown = all ? readings : readings.slice(0, FIRST);

  return (
    <div className="jparents-rec">
      <h3>{tx(A.readingTitle)}</h3>
      {!readings.length ? (
        <p className="jp-note">{fill(tx(A.readingNone), { name: kid.name })}</p>
      ) : (
        <>
          <div className="jparents-reading-sum">
            <p><strong>{summary.checked ? fill(tx(A.readingWeek), { n: summary.checked, pct: summary.greatPct }) : tx(A.readingNoneWeek)}</strong></p>
            {summary.needs && <p>{fill(tx(A.readingNeeds), { area: tx(AREA_TEXT[summary.needs]) })}</p>}
          </div>
          {readings.some((r) => !r.check) && !voiceOn() && <p className="jp-note">{tx(A.readingVoiceOff)}</p>}
          <ul className="jparents-requests">
            {shown.map((r) => <ReadingRow key={`${r.surah}:${r.ayah}`} kid={kid} r={r} />)}
          </ul>
          {!all && readings.length > FIRST && (
            <button type="button" className="tj-pill" style={{ justifySelf: 'center' }} onClick={() => setAll(true)}>{tx(A.showAll)}</button>
          )}
        </>
      )}
      <p className="jp-note">{tx(A.readingsLocal)}</p>
    </div>
  );
}

function ReadingRow({ kid, r }: { kid: Profile; r: Reading }) {
  const tx = useText();
  const lang = useLang();
  const score = verseScore(r.check);
  const heard = r.check && r.check.tip.kind !== 'unheard' ? r.check : null;
  const fixes = heard ? fixesOf(heard).slice(0, 3) : [];
  const stars = STARS[score];

  return (
    <li className="jparents-request jparents-reading" data-score={score}>
      <p className="jparents-request-title">
        <strong>{fill(tx(A.readingSurahVerse), { surah: surahName(surahInfo(r.surah), lang), n: r.ayah })}</strong>
        <span>
          {new Date(r.at).toLocaleDateString(lang)} ·{' '}
          {stars > 0 && (
            <span className="jparents-stars" aria-hidden>
              {[1, 2, 3].map((i) => <Star key={i} size={14} strokeWidth={2.5} fill={i <= stars ? 'currentColor' : 'none'} />)}
            </span>
          )}{' '}
          {tx(SCORE_TEXT[score])}
        </span>
      </p>
      {heard && (
        <p className="tj-voice-words" lang="ar" dir="rtl" style={{ fontFamily: fontStack(MUSHAF_FONT), fontSize: '1.3rem' }}>
          {heard.words.map((w, i) => <span key={i} data-state={heard.states[i]}>{w}</span>)}
        </p>
      )}
      {fixes.length > 0 && (
        <ul className="jparents-fixes">
          {fixes.map((f) => <li key={`${f.kind}-${f.word}`}>{fixText(f, heard!.words, tx)}</li>)}
        </ul>
      )}
      <div className="jparents-takes">
        <TakeButton requestId={readingTakes(kid.id, r.surah)} ayah={r.ayah} />
      </div>
    </li>
  );
}
