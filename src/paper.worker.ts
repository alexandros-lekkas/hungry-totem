import { colourPaper, type Ground } from './paper';

self.onmessage = ({ data }: MessageEvent<Ground>) => {
  const work = colourPaper(data);
  for (;;) {
    const { done, value } = work.next();
    if (done) return void (self as unknown as Worker).postMessage(value, [value.buffer]);
  }
};
