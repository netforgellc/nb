// Records a short video of what is on screen, with sound and the firework's name.
import { fileName } from './postcard';

/** The first plays everywhere, phones included. Plain mp4 is last, because some browsers put things in it that phones can't play. */
const KINDS = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'];
const kind = () => (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream ? undefined : KINDS.find((k) => MediaRecorder.isTypeSupported(k)));
export const canFilm = () => !!kind();

export class Film {
  private canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private tape: MediaRecorder;
  private bits: Blob[] = [];
  private since = performance.now();
  /** So that a slow device does not go on filming for minutes. */
  get long(): boolean {
    return performance.now() - this.since > 40_000;
  }
  constructor(
    private view: HTMLCanvasElement,
    /** Written over the picture. It may change while filming. */
    public name: string,
    sound: MediaStream | null,
  ) {
    const tall = view.height > view.width;
    this.canvas.width = tall ? 720 : 1280;
    this.canvas.height = tall ? 1280 : 720;
    this.g = this.canvas.getContext('2d', { alpha: false })!;
    const stream = this.canvas.captureStream(30);
    for (const t of sound?.getAudioTracks() ?? []) stream.addTrack(t);
    this.tape = new MediaRecorder(stream, { mimeType: kind(), videoBitsPerSecond: 6_000_000 });
    this.tape.ondataavailable = (e) => void (e.data.size && this.bits.push(e.data));
    this.tape.start(1000);
  }
  /** Copy the frame that was just drawn. */
  frame(): void {
    const { width: w, height: h } = this.canvas;
    const { g, view } = this;
    const k = Math.max(w / view.width, h / view.height);
    g.drawImage(view, (w - view.width * k) / 2, (h - view.height * k) / 2, view.width * k, view.height * k);
    g.globalAlpha = Math.min(1, (performance.now() - this.since) / 700);
    g.textAlign = 'left';
    g.shadowColor = '#000c';
    g.shadowBlur = 12;
    g.fillStyle = '#fff3dc';
    g.font = '800 44px Georgia, serif';
    g.fillText(this.name, 36, h - 74, w - 72);
    g.fillStyle = '#ffc64a';
    g.font = '700 24px system-ui, sans-serif';
    g.fillText('Skyburst', 36, h - 36);
    g.shadowBlur = 0;
    g.globalAlpha = 1;
  }
  stop(): Promise<File | null> {
    return new Promise((done) => {
      const end = () => {
        for (const t of this.tape.stream.getVideoTracks()) t.stop();
        const type = (this.tape.mimeType || kind()!).split(';')[0];
        const file = new Blob(this.bits, { type });
        done(file.size > 1000 ? new File([file], `${fileName(this.name)}.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type }) : null);
      };
      this.tape.onstop = end;
      this.tape.onerror = end;
      if (this.tape.state === 'inactive') end();
      else this.tape.stop();
    });
  }
}
