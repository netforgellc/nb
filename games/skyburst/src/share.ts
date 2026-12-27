// The share sheet: a postcard, a link and a video. Uses the phone's own share menu where there is one.
import { canFilm } from './film';
import type { Piece } from './pieces';
import { postcard, titleOf, toFile } from './postcard';
import { linkTo } from './sharecode';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canSend = (file: File) => {
  try {
    return !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
};
export interface ShareHooks {
  closed(): void;
  film(p: Piece): void;
}
export class ShareSheet {
  piece: Piece | null = null;
  get open_(): boolean {
    return !this.root.hidden;
  }
  private picture: File | null = null;
  private video: File | null = null;
  private root = $('#share');
  private address = $<HTMLInputElement>('#link');
  private shown = '';
  constructor(private hooks: ShareHooks) {
    $('#send-link').onclick = () => void this.sendLink();
    $('#copy').onclick = () => void this.copy();
    $('#send-picture').onclick = () => this.picture && void this.send(this.picture);
    $('#film').onclick = () => (this.video ? void this.send(this.video) : this.piece && this.hooks.film(this.piece));
    $('#again').onclick = () => this.piece && this.hooks.film(this.piece);
    $('#shut').onclick = () => this.close();
    this.address.onfocus = () => this.address.select();
  }
  /** Only a video, for a flight where nothing was launched. */
  openVideo(video: File | null, problem = ''): void {
    this.piece = null;
    this.video = video;
    this.picture = null;
    this.root.hidden = false;
    this.root.classList.add('only-video');
    $('#share h2').textContent = 'From the drone';
    const film = $('#film');
    film.hidden = !video;
    if (video) film.textContent = canSend(video) ? 'Send video' : 'Save video';
    $('#again').hidden = true;
    this.tell(problem || (video ? `Your video is ready (${(video.size / 1e6).toFixed(1)} MB).` : ''));
    $('#shut').focus();
  }
  open(p: Piece, photo?: HTMLCanvasElement, video: File | null = null, problem = ''): void {
    this.root.classList.remove('only-video');
    this.piece = p;
    this.video = video;
    this.picture = null;
    const name = titleOf(p);
    this.root.hidden = false;
    $('#share h2').textContent = name;
    this.address.value = linkTo(p, location.href);
    $('#send-link').hidden = !navigator.share;
    const card = postcard(p, photo);
    const img = $<HTMLImageElement>('#card-picture');
    img.alt = `A postcard of ${name}`;
    const button = $<HTMLButtonElement>('#send-picture');
    button.disabled = true;
    // Made ready now, because phones only open their share menu straight after a tap
    void toFile(card, name).then((file) => {
      if (this.piece !== p || !file) return;
      this.picture = file;
      if (this.shown) URL.revokeObjectURL(this.shown);
      img.src = this.shown = URL.createObjectURL(file);
      button.disabled = false;
      button.textContent = canSend(file) ? 'Send picture' : 'Save picture';
    });
    const film = $('#film');
    film.hidden = !canFilm();
    film.textContent = !video ? 'Film it' : canSend(video) ? 'Send video' : 'Save video';
    $('#again').hidden = !video;
    this.tell(problem || (video ? `Your video is ready (${(video.size / 1e6).toFixed(1)} MB).` : ''));
    $('#shut').focus();
  }
  /** Put the sheet away without going back to the game. */
  hide(): void {
    this.root.hidden = true;
    this.piece = null;
    (document.activeElement as HTMLElement | null)?.blur();
  }
  close(): void {
    this.hide();
    this.hooks.closed();
  }
  private tell(text: string): void {
    $('#share-says').textContent = text;
  }
  private async sendLink(): Promise<void> {
    if (!this.piece) return;
    const name = titleOf(this.piece);
    try {
      await navigator.share({ title: `${name} - Skyburst`, text: `I built a firework called ${name}. Light it!`, url: this.address.value });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await this.copy();
    }
  }
  private async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.address.value);
      this.tell('Link copied. Paste it to a friend.');
    } catch {
      // Not allowed, or not a secure page: the old way, or at least select it
      this.address.focus();
      this.address.select();
      this.tell(document.execCommand('copy') ? 'Link copied. Paste it to a friend.' : 'The link is selected. Copy it from here.');
    }
  }
  private async send(file: File): Promise<void> {
    if (canSend(file)) {
      try {
        await navigator.share({ files: [file], title: `${this.piece ? titleOf(this.piece) : 'A firework'} - Skyburst` });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    const url = URL.createObjectURL(file);
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    this.tell(`Saved as ${file.name}.`);
  }
}
