// Makes maps away from the page, so that it doesn't freeze meanwhile.
import type { ZoneId } from './campaign';
import { makeCanyon } from './canyon';
import { makeCoast } from './coast';

onmessage = (e: MessageEvent<{ zone: ZoneId; seed: number }>) => {
  try {
    const zone = (e.data.zone === 'canyon' ? makeCanyon : makeCoast)(e.data.seed);
    const big = [zone.h.buffer, zone.paint.buffer, zone.more.buffer, ...Object.values(zone.props).map((p) => p.buffer)];
    postMessage(zone, { transfer: big as ArrayBuffer[] });
  } catch (err) {
    postMessage(String(err));
  }
};
