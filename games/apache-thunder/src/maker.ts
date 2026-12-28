// Makes maps away from the page, so that it doesn't freeze meanwhile.
import { makeCoast } from './coast';

onmessage = (e: MessageEvent<number>) => {
  try {
    const zone = makeCoast(e.data);
    const big = [zone.h.buffer, zone.paint.buffer, zone.more.buffer, ...Object.values(zone.props).map((p) => p.buffer)];
    postMessage(zone, { transfer: big as ArrayBuffer[] });
  } catch (err) {
    postMessage(String(err));
  }
};
