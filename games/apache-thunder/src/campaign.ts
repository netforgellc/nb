// What you own and how far you are: loadout, upgrades, money, helicopters, and the saved game. No drawing, no simulation.
export type SlotItem = 'rockets' | 'missiles' | 'air' | 'fuel' | 'cabin';
export const SLOTS: Record<SlotItem, { name: string; each: string; good: string }> = {
  rockets: { name: 'Rockets', each: '19 more', good: 'Groups, buildings and trucks' },
  missiles: { name: 'Guided missiles', each: '4 more', good: 'Tanks and big buildings, one at a time' },
  air: { name: 'Air-to-air missiles', each: '4 more', good: 'Hunter helicopters' },
  fuel: { name: 'Extra fuel', each: '4 more minutes', good: 'Long trips. A little slower' },
  cabin: { name: 'Rescue cabin', each: '4 more seats', good: 'Bringing people home in one trip' },
};
export type UpgradeId = 'armor' | 'engines' | 'gun' | 'rockets' | 'missiles' | 'flares' | 'winch' | 'sensors';
export const UPGRADES: Record<UpgradeId, { name: string; levels: [string, string, string] }> = {
  armor: { name: 'Armor', levels: ['Side plates: a quarter less damage', 'Belly plates stop rifles and halve machine guns', 'Survives one deadly hit each trip'] },
  engines: { name: 'Engines', levels: ['Faster', 'Stops and turns quicker', 'Boost: Shift, or tap the left side twice'] },
  gun: { name: 'Gun', levels: ['Fires faster', 'Goes through armor', 'Exploding rounds'] },
  rockets: { name: 'Rockets', levels: ['Fired in fours', 'Wider blast', 'Each one scatters small bombs'] },
  missiles: { name: 'Missiles', levels: ['Lock on faster', 'Two targets at once', 'Dive from above, over hills'] },
  flares: { name: 'Countermeasures', levels: ['4 flares against missiles', '8 flares', 'Drops them by itself'] },
  winch: { name: 'Winch', levels: ['Lifts faster', 'Strong enough to steal parked trucks', 'Hits no longer stop it'] },
  sensors: { name: 'Sensors', levels: ['Small map shows enemies twice as far', 'Small map shows how far they see', 'Marks enemies behind hills'] },
};
export const PRICES = [400, 1800, 4300];
export const SEATS = 2;
export const FUEL = 480;
export const LIVES = 3;
/** Raised whenever old saves would no longer fit the maps or the missions. */
export const RULES = 1;

/** The war zones, in the order they were built. `level` says which is harder. Each is open from the start. */
export type ZoneId = 'coast' | 'canyon' | 'delta' | 'oil';
export const ZONES: Record<ZoneId, { name: string; hard: string; level: number; last: string; land: string }> = {
  coast: { name: 'Desert coast', hard: 'Easy', level: 1, last: 'The warship in the port', land: 'Dunes, old forts and a naval port' },
  canyon: { name: 'Canyon country', hard: 'Medium', level: 2, last: 'The armored train', land: 'Stay below the rim, or be seen from far away' },
  delta: { name: 'River delta', hard: 'Very hard', level: 4, last: 'The dam above their main base', land: 'Gunboats, mist and guns in the reeds' },
  oil: { name: 'Oil fields', hard: 'Hard', level: 3, last: 'Viper, at the refinery', land: 'Searchlights, burning wells and a rival pilot' },
};

export type Levels = Record<UpgradeId, number>;
export const none = (): Levels => ({ armor: 0, engines: 0, gun: 0, rockets: 0, missiles: 0, flares: 0, winch: 0, sensors: 0 });
/** What loadout and upgrades add up to. The simulation only looks at this. */
export interface Gear {
  slots: SlotItem[];
  ups: Levels;
  speed: number;
  accel: number;
  rockets: number;
  missiles: number;
  air: number;
  flares: number;
  seats: number;
  fuel: number;
}
export function gear(slots: SlotItem[], ups: Levels): Gear {
  const n = (k: SlotItem) => slots.filter((s) => s === k).length;
  return {
    slots, ups, speed: 40 * (ups.engines ? 1.13 : 1) * (1 - n('fuel') * 0.05), accel: ups.engines > 1 ? 37 : 27,
    rockets: n('rockets') * 19, missiles: n('missiles') * 4, air: n('air') * 4, flares: [0, 4, 8, 8][ups.flares], seats: SEATS + n('cabin') * 4, fuel: FUEL * (1 + n('fuel') * 0.5),
  };
}
export const STANDARD: SlotItem[] = ['rockets', 'rockets', 'missiles', 'cabin'];
/** The step 1 mission: the plain helicopter it was tuned for. */
export const PLAIN: Gear = { ...gear(['rockets', 'rockets'], none()), fuel: Infinity };
/** For looking around: a bit of everything. */
export const EXPLORE: Gear = { ...gear(['rockets', 'rockets', 'missiles', 'air'], none()), fuel: Infinity, flares: 4, seats: 6 };

export interface JobSave {
  id: string;
  state: 'open' | 'done' | 'failed';
  /** People and loads that will not be there again. */
  home: number;
  lost: number;
  /** The way in is already open. */
  freed: boolean;
  /** The ship: which mounts are gone, and how far along its course it is. */
  gone?: number[];
  at?: number;
}
export interface Save {
  rules: number;
  zone: ZoneId;
  seed: string;
  when: number;
  cash: number;
  /** What there was when the zone began, for when it has to begin again. */
  cash0: number;
  /** How much of the hangar's money was earned here since the zone began. Only in the stored copy. */
  earned?: number;
  lives: number;
  slots: SlotItem[];
  ups: Levels;
  /** Which walls, houses and trees are gone (`Scenery.store`). */
  felled?: string;
  /** Which of the map's enemies are gone. */
  dead: number[];
  level: number;
  jobs: JobSave[];
  /** Fuel and ammunition crates already used, and outposts whose repair crate is taken. */
  used: string[];
  /** Repair crates that wrecked trucks left behind: x, z, x, z... */
  left?: number[];
  tracked: string;
  /** Who flies with you. */
  pal?: string;
  time: number;
  kills: number;
  civilians: number;
  crashes: number;
  won: boolean;
}
export const fresh = (seed: string, zone: ZoneId = 'coast'): Save => ({ rules: RULES, zone, seed, when: 0, cash: 0, cash0: 0, lives: LIVES, slots: [...STANDARD], ups: none(), dead: [], level: 1, jobs: [], used: [], tracked: '', time: 0, kills: 0, civilians: 0, crashes: 0, won: false });
/** The last helicopter is gone: the same zone from the start. Upgrades stay, and half the money earned here. */
export const again = (s: Save): Save => {
  const cash = s.cash > s.cash0 ? s.cash0 + Math.floor((s.cash - s.cash0) / 2) : s.cash;
  return { ...fresh(s.seed, s.zone), cash, cash0: cash, slots: s.slots, ups: s.ups };
};
export const price = (s: Save, id: UpgradeId): number | null => (s.ups[id] < 3 ? PRICES[s.ups[id]] : null);
export function buy(s: Save, id: UpgradeId): boolean {
  const cost = price(s, id);
  if (cost === null || cost > s.cash) return false;
  s.cash -= cost;
  s.ups[id]++;
  return true;
}

const KEY = 'apache-thunder.campaigns';
const HANGAR = 'apache-thunder.hangar';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** What you own, whichever zone or map you fly. */
export interface Hangar {
  cash: number;
  ups: Levels;
  slots: SlotItem[];
}
const owned = (h: Hangar | null): h is Hangar =>
  !!h && Number.isFinite(h.cash) && h.cash >= 0 && Array.isArray(h.slots) && h.slots.length === 4 && h.slots.every((k) => k in SLOTS) && !!h.ups && Object.keys(none()).every((k) => h.ups[k as UpgradeId] >= 0 && h.ups[k as UpgradeId] <= 3);
/** The saved games as they are stored. Broken or outdated ones are left out, never repaired by guessing. */
function stored(store: Store): Save[] {
  try {
    const l = JSON.parse(store.getItem(KEY) ?? '[]') as Save[];
    if (!Array.isArray(l)) return [];
    // The first release had one zone and didn't say which
    return l.filter((s) => s && s.rules === RULES && typeof s.seed === 'string' && Array.isArray(s.dead) && Array.isArray(s.jobs) && owned(s) && s.lives > 0 && ['string', 'undefined'].includes(typeof s.felled)).map((s) => ({ ...s, zone: s.zone ?? 'coast' })).filter((s) => s.zone in ZONES);
  } catch {
    return [];
  }
}
export function hangar(store: Store): Hangar {
  try {
    const h = JSON.parse(store.getItem(HANGAR) ?? 'null') as Hangar | null;
    if (owned(h)) return h;
  } catch {
    // Put together from the saved games below
  }
  // Until now each map had its own money and upgrades: keep the best of each upgrade, and all the money
  const l = stored(store);
  const [old, shared] = [l.filter((s) => s.earned === undefined), l.filter((s) => s.earned !== undefined)];
  const ups = none();
  for (const s of l) for (const k of Object.keys(ups) as UpgradeId[]) ups[k] = Math.max(ups[k], s.ups[k]);
  return { cash: old.reduce((a, s) => a + s.cash, 0) + Math.max(0, ...shared.map((s) => s.cash)), ups, slots: [...(l[0]?.slots ?? STANDARD)] };
}
/** Every campaign under way, each with what is in the hangar now. */
export function readAll(store: Store): Save[] {
  const h = hangar(store);
  return stored(store).map((s) => {
    const earned = s.earned ?? Math.max(0, s.cash - s.cash0);
    return { ...s, cash: h.cash, cash0: Math.max(0, h.cash - earned), ups: { ...h.ups }, slots: [...h.slots] };
  });
}
/** The campaign on this map, or a new one with everything you own. */
export function open(store: Store, zone: ZoneId, seed: string): Save {
  const s = readAll(store).find((q) => q.seed === seed && q.zone === zone);
  if (s) return s;
  const h = hangar(store);
  return { ...fresh(seed, zone), cash: h.cash, cash0: h.cash, ups: { ...h.ups }, slots: [...h.slots] };
}
/** One campaign per map, and one hangar for all. The twelve played last are kept. */
export function write(store: Store, s: Save): boolean {
  try {
    // Read first: until the hangar exists, it is put together from these
    const all = readAll(store).map((q) => ({ ...q, earned: Math.max(0, q.cash - q.cash0) }));
    const mine = { ...structuredClone(s), earned: Math.max(0, s.cash - s.cash0) };
    store.setItem(HANGAR, JSON.stringify({ cash: s.cash, ups: s.ups, slots: s.slots } satisfies Hangar));
    store.setItem(KEY, JSON.stringify([mine, ...all.filter((q) => q.seed !== s.seed || q.zone !== s.zone)].slice(0, 12)));
    return true;
  } catch {
    return false;
  }
}
