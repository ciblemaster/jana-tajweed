/**
 * Whether the recording waits for the child after a verse: after every verse with "My turn" on, and always after the
 * verse practised again from the corrections, so practising never runs on into the rest of the surah.
 */
export function turnDue(myTurn: boolean, practising: number | null, ayah: number): boolean {
  return myTurn || practising === ayah;
}

/**
 * The line shown under a verse the child just recited about its voice check: listening, could not check (voice feedback
 * on, but the checker gave no answer), or how a grown-up turns voice feedback on. A failed check is never silent, so it
 * is not mistaken for a reading with nothing to correct.
 */
export function checkNote(voice: boolean, state: 'checking' | 'none' | 'heard' | undefined): 'checking' | 'failed' | 'askGrownUp' | null {
  if (state === 'checking') return 'checking';
  if (!voice) return state === 'heard' ? null : 'askGrownUp';
  return state === 'none' ? 'failed' : null;
}
