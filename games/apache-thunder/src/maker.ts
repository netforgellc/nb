// Makes maps away from the page, so that it doesn't freeze meanwhile.
import type { ZoneId } from './campaign';
import { makeCanyon } from './canyon';
import { makeCoast } from './coast';
import { makeDelta } from './delta';
import { makeOil } from './oil';

const MAKE = { coast: makeCoast, canyon: makeCanyon, delta: makeDelta, oil: makeOil };

onmessage = (e: MessageEvent<{ zone: ZoneId; seed: number }>) => {
  try {
    const zone = MAKE[e.data.zone](e.data.seed);
    const big = [zone.h.buffer, zone.paint.buffer, zone.more.buffer, ...Object.values(zone.props).map((p) => p.buffer)];
    postMessage(zone, { transfer: big as ArrayBuffer[] });
  } catch (err) {
    postMessage(String(err));
  }
};
