import type { CheckLetter, Heard } from '../core';
import { apiUrl } from '../core/api';
import { readAccount } from './sync';

/** Voice feedback is turned on per device by a grown-up, and needs their account: the recording goes to our server. */
const KEY = 'jana-voice';

export function voiceOn(): boolean {
  try {
    return !!readAccount() && localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function setVoiceOn(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    // Off without storage.
  }
}

/** What the server can do with a child's voice: check a recording, and listen live. */
async function voiceState(): Promise<{ available: boolean; live: boolean }> {
  try {
    const res = await fetch(apiUrl('/voice'), { credentials: 'include' });
    const body = res.ok ? ((await res.json()) as { available?: boolean; live?: boolean }) : {};
    return { available: !!body.available, live: !!body.live };
  } catch {
    return { available: false, live: false };
  }
}

/** Whether the server can check recordings at all. */
export const voiceAvailable = async (): Promise<boolean> => (await voiceState()).available;
/** Whether the server can listen to a recitation live. */
export const liveAvailable = async (): Promise<boolean> => (await voiceState()).live;

function pcmBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

async function hear(body: object): Promise<{ text?: string; heard?: Heard[] } | null> {
  try {
    const res = await fetch(apiUrl('/voice/hear'), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.ok ? ((await res.json()) as { text?: string; heard?: Heard[] }) : null;
  } catch {
    return null;
  }
}

/** Live recitation: the words in a phrase of the child's voice. It is heard and forgotten; null when it could not be. */
export async function hearPhrase(pcm: Int16Array): Promise<string | null> {
  const answer = await hear({ audio: pcmBase64(pcm) });
  return typeof answer?.text === 'string' ? answer.text : null;
}

/** Live recitation: where each letter of these words is in the phrase. */
export async function alignPhrase(letters: CheckLetter[], pcm: Int16Array): Promise<Heard[] | null> {
  const answer = await hear({ audio: pcmBase64(pcm), letters: letters.map((l) => ({ text: l.text, rule: l.rule ?? null, word: l.word })) });
  return Array.isArray(answer?.heard) && answer.heard.length === letters.length ? answer.heard : null;
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Sends one verse the child recited; the answer says where each letter was heard. Null when it could not be checked. */
export async function checkRecitation(letters: CheckLetter[], recording: Blob): Promise<Heard[] | null> {
  try {
    const res = await fetch(apiUrl('/voice/check'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ letters: letters.map((l) => ({ text: l.text, rule: l.rule ?? null, word: l.word })), audio: await toBase64(recording) })
    });
    if (!res.ok) return null;
    const { heard } = (await res.json()) as { heard: Heard[] };
    return Array.isArray(heard) && heard.length === letters.length ? heard : null;
  } catch {
    return null;
  }
}
