/** Hands a file to whoever pressed the button. Nothing goes anywhere by itself. */

export const still = (canvas: HTMLCanvasElement, name: string): Promise<File | undefined> =>
  new Promise((done) => canvas.toBlob((b) => done(b ? new File([b], `${name}.jpg`, { type: 'image/jpeg' }) : undefined), 'image/jpeg', 0.92));

const FINGERS = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
/** Here files are sent. On a computer they are saved. */
export const phone = (): boolean => FINGERS() && !!navigator.canShare;
/** Phones have a way to send a file to a friend. It has to come straight after a touch. */
export const sends = (file: File): boolean => FINGERS() && !!navigator.canShare?.({ files: [file] });

/** `again`: the phone wants one more touch first. */
export async function give(file: File): Promise<'done' | 'again'> {
  if (sends(file)) {
    try {
      await navigator.share({ files: [file] });
      return 'done';
    } catch (e) {
      const { name } = e as Error;
      if (name === 'AbortError') return 'done';
      if (name === 'NotAllowedError' || name === 'InvalidStateError') return 'again';
    }
  }
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'done';
}
