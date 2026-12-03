import { RATE } from '../core';

/**
 * The microphone as a stream of 16 kHz samples, for live recitation. Nothing is recorded or kept: each piece is handed
 * over as it comes and forgotten.
 */
export interface LiveMic {
  stop(): void;
}

/** Sound at the microphone's own rate, brought down to 16 kHz by averaging. Keeps what is left over for the next piece. */
export function downsampler(fromRate: number) {
  const step = fromRate / RATE;
  let rest = new Float32Array(0);
  return (input: Float32Array): Int16Array => {
    const all = new Float32Array(rest.length + input.length);
    all.set(rest);
    all.set(input, rest.length);
    const count = Math.floor(all.length / step);
    const out = new Int16Array(count);
    for (let i = 0; i < count; i++) {
      const [a, b] = [Math.floor(i * step), Math.max(Math.floor(i * step) + 1, Math.floor((i + 1) * step))];
      let sum = 0;
      for (let j = a; j < b; j++) sum += all[j];
      out[i] = Math.max(-1, Math.min(1, sum / (b - a))) * 32767;
    }
    rest = all.slice(Math.floor(count * step));
    return out;
  };
}

/** Opens the microphone and hands over its sound piece by piece. Null if the microphone is refused or missing. */
export async function openLiveMic(onSound: (pcm: Int16Array) => void): Promise<LiveMic | null> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  } catch {
    return null;
  }
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const context = new Context();
  void context.resume();
  const source = context.createMediaStreamSource(stream);
  // The old way of reading samples, kept because it is the one every phone's browser has.
  const reader = context.createScriptProcessor(4096, 1, 1);
  const down = downsampler(context.sampleRate);
  reader.onaudioprocess = (e) => onSound(down(e.inputBuffer.getChannelData(0)));
  // It only runs when its sound goes somewhere: to a silent end, so the child does not hear themselves.
  const mute = context.createGain();
  mute.gain.value = 0;
  source.connect(reader);
  reader.connect(mute);
  mute.connect(context.destination);
  return {
    stop() {
      reader.onaudioprocess = null;
      source.disconnect();
      reader.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void context.close();
    }
  };
}
