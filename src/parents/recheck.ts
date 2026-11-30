import { voiceAvailable, voiceOn } from '../account/voice';
import { checkStoredVerse } from '../tajweed/VoiceCheck';
import { loadTake } from './recordings';
import { readingTakes, setReadingCheck, unchecked } from './readings';

/** The most takes checked in one go, so a long wait never floods the voice check. */
const AT_ONCE = 10;
let running: Promise<boolean> | null = null;

/**
 * Sends the takes still "not checked yet" to the voice check, oldest first, when a grown-up turned voice feedback on
 * and the service answers. True when some were heard.
 */
export function recheckReadings(childId: string): Promise<boolean> {
  running ??= (async () => {
    if (!voiceOn() || !(await voiceAvailable())) return false;
    let heard = false;
    for (const r of unchecked(childId).slice(0, AT_ONCE)) {
      const take = await loadTake(readingTakes(childId, r.surah), r.ayah);
      if (!take) continue;
      const check = await checkStoredVerse(r.surah, r.ayah, take);
      if (!check) break; // The service stopped answering: the rest wait for next time.
      setReadingCheck(childId, r.surah, r.ayah, r.at, check);
      heard = true;
    }
    return heard;
  })().finally(() => (running = null));
  return running;
}
