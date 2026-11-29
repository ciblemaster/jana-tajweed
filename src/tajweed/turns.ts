/**
 * Whether the recording waits for the child after a verse: after every verse with "My turn" on, and always after the
 * verse practised again from the corrections, so practising never runs on into the rest of the surah.
 */
export function turnDue(myTurn: boolean, practising: number | null, ayah: number): boolean {
  return myTurn || practising === ayah;
}
