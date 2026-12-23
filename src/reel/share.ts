/** Makes a file out of what a canvas shows, and hands it to whoever pressed the button. Nothing goes anywhere by itself. */

/** What this browser can write, best first. Phones and chats take mp4 more gladly than webm, and H.264 in it more gladly than anything newer. */
const TYPES = ['video/mp4;codecs=avc1.4d0028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.4d0028,opus', 'video/mp4;codecs=avc1.42E01F,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export const videoType = (): string | undefined =>
  typeof MediaRecorder === 'function' && typeof HTMLCanvasElement.prototype.captureStream === 'function' ? TYPES.find((t) => MediaRecorder.isTypeSupported(t)) : undefined;

export interface Recording {
  /** The finished file. Nothing if the browser made nothing. */
  end(): Promise<File | undefined>;
  drop(): void;
}

export function record(canvas: HTMLCanvasElement, sound: MediaStream | undefined, name: string): Recording | undefined {
  const type = videoType();
  if (!type) return undefined;
  const picture = canvas.captureStream(30);
  const stream = new MediaStream([...picture.getVideoTracks(), ...(sound?.getAudioTracks() ?? [])]);
  const parts: Blob[] = [];
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 7e6, audioBitsPerSecond: 128e3 });
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const over = new Promise<void>((done) => { recorder.onstop = recorder.onerror = () => done(); });
  const stop = async () => {
    if (recorder.state !== 'inactive') recorder.stop();
    await over;
    picture.getTracks().forEach((t) => t.stop());
  };
  recorder.start(1000);
  return {
    async end() {
      await stop();
      const plain = type.split(';')[0];
      const blob = new Blob(parts, { type: plain });
      return blob.size > 20000 ? new File([blob], `${name}.${plain.split('/')[1]}`, { type: plain }) : undefined;
    },
    drop: () => void stop(),
  };
}

export const still = (canvas: HTMLCanvasElement, name: string): Promise<File | undefined> =>
  new Promise((done) => canvas.toBlob((b) => done(b ? new File([b], `${name}.jpg`, { type: 'image/jpeg' }) : undefined), 'image/jpeg', 0.92));

const FINGERS = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
/** Phones have a way to send a file to a friend. It has to come straight after a touch. */
export const sends = (file: File): boolean => FINGERS() && !!navigator.canShare?.({ files: [file] });

/** False when they changed their mind. */
export async function give(file: File): Promise<boolean> {
  if (sends(file)) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
