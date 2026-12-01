import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRecitationWhy, setVoiceOn, voiceOn, voiceState } from '../src/account/voice';

const store = new Map<string, string>();
const letters = [{ text: 'ق', rule: null, word: 0 }];
const take = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mp4' });

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k)
  });
});
afterEach(() => vi.unstubAllGlobals());

const signIn = () => store.set('jana-account', JSON.stringify({ email: 'a@b.c' }));
const answer = (status: number, body: unknown = {}) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe('Voice feedback on a device', () => {
  it('is on once a grown-up is signed in, until they turn it off', () => {
    expect(voiceOn()).toBe(false);
    signIn();
    expect(voiceOn()).toBe(true);
    setVoiceOn(false);
    expect(voiceOn()).toBe(false);
    setVoiceOn(true);
    expect(voiceOn()).toBe(true);
  });

  it('says why a recording would not be checked', async () => {
    expect(await voiceState()).toBe('signed_out');
    signIn();
    setVoiceOn(false);
    expect(await voiceState()).toBe('turned_off');
    setVoiceOn(true);
    answer(200, { available: false });
    expect(await voiceState()).toBe('unavailable');
    answer(200, { available: true });
    expect(await voiceState()).toBe('on');
  });
});

describe('A verse sent to the voice check', () => {
  it('comes back heard, or with why it was not', async () => {
    answer(200, { heard: [{ start: 0, end: 1, score: 0.9 }] });
    expect(Array.isArray(await checkRecitationWhy(letters, take))).toBe(true);
    for (const [status, why] of [[401, 'signed_out'], [422, 'bad_audio'], [429, 'busy'], [503, 'unavailable'], [500, 'failed']] as const) {
      answer(status);
      expect(await checkRecitationWhy(letters, take)).toBe(why);
    }
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await checkRecitationWhy(letters, take)).toBe('unavailable');
    expect(await checkRecitationWhy(letters, new Blob([]))).toBe('bad_audio');
  });
});
