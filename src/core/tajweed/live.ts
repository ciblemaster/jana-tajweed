import { judgeRecitation, isHum, type CheckLetter, type Heard } from './feedback';
import { follow, heardWords, type FollowState } from './follow';
import type { TajweedRule } from './types';

/**
 * A recitation checked while the child recites. The microphone's sound comes in small pieces; it is cut into phrases
 * at the child's pauses. While a phrase is being said, the words heard so far light up. When it ends, each of its
 * words is settled: said right, said wrong, or skipped, and a long sound held too short is pointed out.
 *
 * Two listeners decide together, so a child is not told off for a listener's mistake: a word the first one did not
 * hear right is only a mistake if the second one, given the words of the text, does not find it in the sound either.
 */

/** The listeners, wherever they run. Both answer null when they could not listen (no service, no network). */
export interface Ear {
  /** The words in a phrase of 16 kHz mono sound. */
  hear(pcm: Int16Array): Promise<string | null>;
  /** Where each letter of these words is in the phrase, and how surely (the aligner of the voice check). */
  align?(letters: CheckLetter[], pcm: Int16Array): Promise<Heard[] | null>;
}

export interface LiveTextWord {
  text: string;
  letters: { text: string; rule?: TajweedRule | null }[];
}

export interface LiveWord {
  /** Settled once the phrase it was said in is over. */
  state?: FollowState;
  /** What was heard in its place, for a word said wrong. */
  heard?: string;
  /** A long sound or a hum in it that was held too short. */
  hold?: { counts: number; hum: boolean };
  /** Heard in the phrase being said now: lit, not settled yet. */
  lit?: boolean;
}

export interface LiveState {
  words: LiveWord[];
  /** The word to say next. */
  next: number;
  /** Whether the child's voice is being heard right now. */
  voice: boolean;
  /** Phrases whose words are still being settled. */
  settling: number;
  /** Set when a listener could not be reached: the recitation is not being checked. */
  failed: boolean;
}

export const RATE = 16000;
/** A pause this long ends a phrase. */
export const PAUSE_MS = 700;
/** A phrase with no pause is cut here: the listener hears best a few seconds at a time. */
export const PHRASE_MAX_MS = 14000;
/** How often the words heard so far are asked for while a phrase is being said. */
export const GLANCE_MS = 1000;
/** Sound kept from before the voice starts, so the first letter is whole. */
const LEAD_MS = 300;
/** How far back a child may go to say words again (to correct themselves, or to take a verse from its start). */
const BACK_WORDS = 15;
/** The quietest a voice can be, as a share of the loudest sound there is; and how far above the room's own noise. */
const VOICE_FLOOR = 0.008;
const OVER_NOISE = 3;

const loudness = (pcm: Int16Array) => {
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
  return pcm.length ? Math.sqrt(sum / pcm.length) / 32768 : 0;
};

function join(chunks: Int16Array[]): Int16Array {
  const out = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const ms = (samples: number) => (samples / RATE) * 1000;

export class LiveRecitation {
  private words: LiveWord[];
  private next = 0;
  private chunks: Int16Array[] = [];
  private samples = 0;
  /** In the phrase being said: whether a voice was heard, the silence since, and the sound since the last glance. */
  private spoke = false;
  private quietMs = 0;
  private sinceGlanceMs = 0;
  private noise = 0;
  private voice = false;
  private glancing = false;
  /** Counts the phrases, so a glance that comes back after its phrase ended is dropped. */
  private phrase = 0;
  private settling = 0;
  private failed = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private text: LiveTextWord[],
    private ear: Ear,
    private onChange: (state: LiveState) => void = () => {}
  ) {
    this.words = text.map(() => ({}));
  }

  get state(): LiveState {
    return { words: this.words.map((w) => ({ ...w })), next: this.next, voice: this.voice, settling: this.settling, failed: this.failed };
  }

  private changed() {
    this.onChange(this.state);
  }

  /** The next piece of sound from the microphone, of any length. */
  push(chunk: Int16Array) {
    if (!chunk.length) return;
    const loud = loudness(chunk);
    const isVoice = loud > Math.max(VOICE_FLOOR, this.noise * OVER_NOISE);
    // The room's own noise: followed slowly, from the quiet pieces only.
    if (!isVoice) this.noise = this.noise ? this.noise * 0.9 + loud * 0.1 : loud;
    const length = ms(chunk.length);
    this.chunks.push(chunk);
    this.samples += chunk.length;

    if (isVoice) {
      this.spoke = true;
      this.quietMs = 0;
    } else if (this.spoke) this.quietMs += length;
    else {
      // Nothing said yet: only the last moment of silence is kept.
      while (this.chunks.length > 1 && ms(this.samples - this.chunks[0].length) >= LEAD_MS) this.samples -= this.chunks.shift()!.length;
    }
    if (isVoice !== this.voice) {
      this.voice = isVoice;
      this.changed();
    }
    if (!this.spoke) return;
    this.sinceGlanceMs += length;
    if (this.quietMs >= PAUSE_MS || ms(this.samples) >= PHRASE_MAX_MS) this.endPhrase();
    else if (isVoice && this.sinceGlanceMs >= GLANCE_MS && !this.glancing && !this.settling) this.glance();
  }

  /** The recitation is over: the last phrase is settled. Resolves once every word is. */
  async finish(): Promise<LiveState> {
    if (this.spoke) this.endPhrase();
    this.chunks = [];
    this.samples = 0;
    await this.queue;
    this.voice = false;
    this.changed();
    return this.state;
  }

  /** While a phrase is being said: the words heard so far light up. Nothing is called wrong yet. */
  private glance() {
    const phrase = this.phrase;
    this.glancing = true;
    this.sinceGlanceMs = 0;
    void this.ear.hear(join(this.chunks)).then((heard) => {
      this.glancing = false;
      if (heard === null || phrase !== this.phrase) return;
      const from = this.next;
      const seen = follow(this.text.slice(from).map((w) => w.text), heardWords(heard), true);
      this.words.forEach((w) => delete w.lit);
      seen.words.forEach((w, k) => {
        if (w.state === 'right' && !this.words[from + k].state) this.words[from + k].lit = true;
      });
      this.changed();
    }, () => {
      this.glancing = false;
    });
  }

  private endPhrase() {
    const pcm = join(this.chunks);
    this.chunks = [];
    this.samples = 0;
    this.spoke = false;
    this.quietMs = 0;
    this.sinceGlanceMs = 0;
    this.phrase++;
    this.settling++;
    this.changed();
    this.queue = this.queue.then(() => this.settle(pcm)).catch(() => {
      this.failed = true;
    }).then(() => {
      this.settling--;
      this.changed();
    });
  }

  /** Where in the text a phrase was said: on from the last word, or back a little when the child says words again. */
  private locate(said: string[]) {
    let best = { from: this.next, found: follow(this.text.slice(this.next).map((w) => w.text), said), score: -Infinity };
    const score = (f: typeof best.found) => f.words.reduce((n, w) => n + (w.state === 'right' ? 1 : -1), 0) - f.extra;
    best.score = score(best.found);
    for (let from = this.next - 1; from >= Math.max(0, this.next - BACK_WORDS); from--) {
      const found = follow(this.text.slice(from).map((w) => w.text), said);
      // Going back must be clearly better: its first word said right, and a better fit than carrying on.
      if (found.words[0]?.state === 'right' && score(found) > best.score) best = { from, found, score: score(found) };
    }
    return best;
  }

  private async settle(pcm: Int16Array) {
    const heard = await this.ear.hear(pcm);
    this.words.forEach((w) => delete w.lit);
    if (heard === null) {
      this.failed = true;
      return;
    }
    this.failed = false;
    const said = heardWords(heard);
    if (!said.length) return;
    const { from, found } = this.locate(said);
    const settled: LiveWord[] = found.words.map((w) => (w.state === 'wrong' ? { state: w.state, heard: w.heard } : { state: w.state }));

    // The second listener: given the words of the text, does it find them in the sound?
    // Only where the first listener followed most of the phrase: given the wrong words, the second finds some anyway.
    const followed = settled.filter((w) => w.state === 'right').length * 2 >= settled.length;
    // Words skipped before the phrase began are not in its sound: it is asked about the words from the first one said.
    const lead = settled.findIndex((w) => w.state !== 'missed');
    if (this.ear.align && followed && lead >= 0) {
      const asked = settled.slice(lead);
      const letters: CheckLetter[] = asked.flatMap((_, k) => this.text[from + lead + k].letters.map((l) => ({ text: l.text, rule: l.rule ?? null, word: k })));
      const where = await this.ear.align(letters, pcm).catch(() => null);
      if (where && where.length === letters.length) {
        const judged = judgeRecitation(letters, where);
        const holds = new Map(judged.fixes.flatMap((f) => (f.kind === 'hold' ? [[f.word, f] as const] : [])));
        asked.forEach((w, k) => {
          // Found clearly in the sound ('almost' with a sound held short is a clear word too): it was said.
          const found = judged.words[k] === 'good' || (judged.words[k] === 'almost' && holds.has(k));
          if (w.state !== 'right' && found) settled[lead + k] = { state: 'right' };
          const hold = holds.get(k);
          if (hold && settled[lead + k].state === 'right') settled[lead + k].hold = { counts: hold.counts, hum: isHum(hold.rule) };
        });
      }
    }
    settled.forEach((w, k) => (this.words[from + k] = w));
    this.next = Math.max(this.next, from + settled.length);
  }
}
