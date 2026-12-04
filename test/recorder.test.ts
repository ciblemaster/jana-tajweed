import { describe, expect, it } from 'vitest';
import { Mic } from '../src/tajweed/useRecorder';

/** A fake microphone: every open gives a new stream whose tracks remember being stopped. */
function fakes() {
  const opened: { stopped: boolean }[] = [];
  const getUserMedia = async () => {
    const track = { stopped: false, stop() { this.stopped = true; } };
    opened.push(track);
    return { getTracks: () => [track] } as unknown as MediaStream;
  };
  class Recorder {
    state = 'inactive';
    mimeType = 'audio/mp4';
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor(public stream: MediaStream) {}
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['sound']) });
      this.onstop?.();
    }
  }
  return { opened, mic: new Mic(getUserMedia, Recorder as unknown as typeof MediaRecorder) };
}

describe('the microphone on a turn', () => {
  it('asks once for permission, and does not stay open after asking', async () => {
    const { opened, mic } = fakes();
    expect(await mic.allow()).toBe(true);
    expect(opened).toHaveLength(1);
    expect(opened[0].stopped).toBe(true);
  });

  it('opens a new microphone for every take, since iPhone silences one left open while the sheikh played', async () => {
    const { opened, mic } = fakes();
    await mic.allow();
    await mic.startTake();
    await mic.endTake();
    await mic.startTake();
    expect(opened).toHaveLength(3);
  });

  it('hands back the take and closes the microphone when the take ends', async () => {
    const { opened, mic } = fakes();
    await mic.startTake();
    const take = await mic.endTake();
    expect(take?.size).toBe(5);
    expect(opened.every((t) => t.stopped)).toBe(true);
  });

  it('gives no take when nothing was recording', async () => {
    const { mic } = fakes();
    expect(await mic.endTake()).toBeNull();
  });
});

describe('ending a take that is still starting', () => {
  it('waits for it, so the microphone is never left recording', async () => {
    const { opened, mic } = fakes();
    void mic.startTake();
    const take = await mic.endTake();
    expect(take?.size).toBe(5);
    expect(opened.every((t) => t.stopped)).toBe(true);
    expect(mic.recording).toBe(false);
  });
});
