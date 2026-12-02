import { useCallback, useEffect, useRef, useState } from 'react';

export type RecorderStatus = 'off' | 'asking' | 'ready' | 'recording' | 'denied';

const MIC: MediaStreamConstraints = { audio: { echoCancellation: true, noiseSuppression: true } };

/**
 * The microphone, opened for one take at a time and closed straight after. On an iPhone a microphone left open while
 * the sheikh's recitation plays goes silent when it pauses for the child's turn: a take recorded on it is empty. So
 * every take opens a new one, and nothing stays open between turns.
 */
export class Mic {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  /** A take being started: ending it waits for that, so a quick "I'm done" never leaves the microphone recording. */
  private starting: Promise<boolean> | null = null;

  constructor(
    private open: (c: MediaStreamConstraints) => Promise<MediaStream>,
    private Recorder: typeof MediaRecorder
  ) {}

  /** Asks for the microphone once, so the child is not asked in the middle of a turn. False if refused. */
  async allow(): Promise<boolean> {
    try {
      const s = await this.open(MIC);
      s.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      return false;
    }
  }

  get recording(): boolean {
    return this.recorder?.state === 'recording';
  }

  /** Opens a new microphone and starts a take. False if the microphone could not be opened. */
  startTake(): Promise<boolean> {
    this.starting ??= this.begin().finally(() => (this.starting = null));
    return this.starting;
  }

  private async begin(): Promise<boolean> {
    if (this.recording) return true;
    this.close();
    try {
      this.stream = await this.open(MIC);
      this.chunks = [];
      const rec = new this.Recorder(this.stream);
      rec.ondataavailable = (e) => {
        if (e.data.size) this.chunks.push(e.data);
      };
      rec.start();
      this.recorder = rec;
      return true;
    } catch {
      this.close();
      return false;
    }
  }

  /** Ends the take, closes the microphone, and hands back the take's sound (null if nothing was recorded). */
  async endTake(): Promise<Blob | null> {
    if (this.starting) await this.starting;
    const rec = this.recorder;
    if (!rec || rec.state !== 'recording') {
      this.close();
      return null;
    }
    return new Promise<Blob | null>((resolve) => {
      rec.onstop = () => {
        const take = this.chunks.length ? new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' }) : null;
        this.recorder = null;
        this.close();
        resolve(take);
      };
      rec.stop();
    });
  }

  /** Stops any take and lets go of the microphone. */
  close() {
    if (this.recorder?.state === 'recording') this.recorder.stop();
    this.recorder = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}

/**
 * The child's voice, one take at a time. Permission is asked once, when recording is turned on; the microphone itself
 * is only open during a take. Takes stay on this device unless a grown-up's voice feedback checks them.
 */
export function useRecorder() {
  const mic = useRef<Mic | null>(null);
  const [status, setStatus] = useState<RecorderStatus>('off');

  useEffect(() => () => mic.current?.close(), []);

  /** Asks for the microphone. False if the child (or the browser) said no. */
  const enable = useCallback(async (): Promise<boolean> => {
    if (mic.current) return true;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatus('denied');
      return false;
    }
    setStatus('asking');
    const next = new Mic((c) => navigator.mediaDevices.getUserMedia(c), MediaRecorder);
    if (!(await next.allow())) {
      setStatus('denied');
      return false;
    }
    mic.current = next;
    setStatus('ready');
    return true;
  }, []);

  const disable = useCallback(() => {
    mic.current?.close();
    mic.current = null;
    setStatus('off');
  }, []);

  const start = useCallback(async () => {
    const m = mic.current;
    if (!m || m.recording) return;
    setStatus((await m.startTake()) ? 'recording' : 'ready');
  }, []);

  /** Ends the take and hands back its sound, or null if nothing was recording. */
  const stop = useCallback(async () => {
    const m = mic.current;
    if (!m) return null;
    const take = await m.endTake();
    setStatus(mic.current ? 'ready' : 'off');
    return take;
  }, []);

  return { status, enable, disable, start, stop };
}
