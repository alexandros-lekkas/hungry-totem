/** Listens to one voice and hands it on in small pieces, at half the rate. Silence is not handed on. Runs beside the page, in the browser's own sound thread (src/keep.ts). */
const LONG = 2048;

class Listen extends AudioWorkletProcessor {
  wave = new Int16Array(LONG);
  n = 0;
  at = 0;
  odd = 0;
  half = false;
  loud = 0;
  gone = false;
  constructor() {
    super();
    // Any word from the page means that nobody listens any more. Silence alone does not: whoever is quiet speaks again.
    this.port.onmessage = () => { this.gone = true; this.port.close(); };
  }
  process([[sound]]) {
    // Only this ends it. Else the browser keeps it for as long as there is any sound.
    if (this.gone) return false;
    // Nothing connected: whatever was begun belongs to before.
    if (!sound) { this.n = 0; this.half = false; this.loud = 0; return true; }
    for (let i = 0; i < sound.length; i++) {
      if (!this.half) { this.odd = sound[i]; this.half = true; continue; }
      this.half = false;
      if (!this.n) this.at = currentTime + i / sampleRate;
      const v = Math.max(-1, Math.min(1, (this.odd + sound[i]) / 2));
      this.loud = Math.max(this.loud, Math.abs(v));
      this.wave[this.n++] = v * 32767;
      if (this.n < LONG) continue;
      if (this.loud > 0.0008) this.port.postMessage({ at: this.at, wave: this.wave }, [this.wave.buffer]), (this.wave = new Int16Array(LONG));
      this.n = 0;
      this.loud = 0;
    }
    return true;
  }
}
registerProcessor('listen', Listen);
