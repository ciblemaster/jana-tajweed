import type { CheckLetter, Heard } from '../core';
import { apiUrl } from '../core/api';
import { readAccount } from './sync';

/**
 * Voice feedback needs a grown-up's account on this device: the recording goes to our server. Once they are signed
 * in it is on, so the child sees their mistakes, until a grown-up turns it off on the grown-ups' page.
 */
const KEY = 'jana-voice';

export function voiceOn(): boolean {
  try {
    return !!readAccount() && localStorage.getItem(KEY) !== 'off';
  } catch {
    return false;
  }
}

export function setVoiceOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Without storage it stays as it was.
  }
}

/** Why a recorded verse was not checked, so the child (or the grown-up) is told instead of seeing nothing. */
export type VoiceProblem = 'signed_out' | 'turned_off' | 'unavailable' | 'bad_audio' | 'busy' | 'failed';

/** Whether a recording made now can be checked, or why not. */
export async function voiceState(): Promise<'on' | VoiceProblem> {
  if (!readAccount()) return 'signed_out';
  if (!voiceOn()) return 'turned_off';
  return (await voiceAvailable()) ? 'on' : 'unavailable';
}

/** Whether the server can check recordings at all. */
export async function voiceAvailable(): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/voice'), { credentials: 'include' });
    return res.ok && ((await res.json()) as { available: boolean }).available;
  } catch {
    return false;
  }
}

const toBase64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** Sends one verse the child recited; the answer says where each letter was heard. Null when it could not be checked. */
export async function checkRecitation(letters: CheckLetter[], recording: Blob): Promise<Heard[] | null> {
  const heard = await checkRecitationWhy(letters, recording);
  return Array.isArray(heard) ? heard : null;
}

const PROBLEMS: Record<number, VoiceProblem> = { 401: 'signed_out', 413: 'bad_audio', 422: 'bad_audio', 429: 'busy', 502: 'unavailable', 503: 'unavailable', 504: 'unavailable' };

/** As checkRecitation, with why it could not be checked. */
export async function checkRecitationWhy(letters: CheckLetter[], recording: Blob): Promise<Heard[] | VoiceProblem> {
  if (!recording.size) return 'bad_audio';
  try {
    const res = await fetch(apiUrl('/voice/check'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ letters: letters.map((l) => ({ text: l.text, rule: l.rule ?? null, word: l.word })), audio: await toBase64(recording) })
    });
    if (!res.ok) return PROBLEMS[res.status] ?? 'failed';
    const { heard } = (await res.json()) as { heard: Heard[] };
    return Array.isArray(heard) && heard.length === letters.length ? heard : 'failed';
  } catch {
    return 'unavailable';
  }
}
