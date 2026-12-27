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
export const PRICES = [1000, 2000, 3500];
export const SEATS = 2;
export const FUEL = 480;
export const LIVES = 3;
/** Raised whenever old saves would no longer fit the maps or the missions. */
export const RULES = 1;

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
  seed: string;
  when: number;
  cash: number;
  /** What there was when the zone began, for when it has to begin again. */
  cash0: number;
  lives: number;
  slots: SlotItem[];
  ups: Levels;
  /** Which walls, houses and trees are gone (`Scenery.store`). */
  felled?: string;
  /** Which of the map's enemies are gone. */
  dead: number[];
  level: number;
  jobs: JobSave[];
  /** Fuel and ammunition crates already used. */
  used: string[];
  tracked: string;
  /** Who flies with you. */
  pal?: string;
  time: number;
  kills: number;
  civilians: number;
  crashes: number;
  won: boolean;
}
export const fresh = (seed: string): Save => ({ rules: RULES, seed, when: 0, cash: 0, cash0: 0, lives: LIVES, slots: [...STANDARD], ups: none(), dead: [], level: 1, jobs: [], used: [], tracked: '', time: 0, kills: 0, civilians: 0, crashes: 0, won: false });
/** The last helicopter is gone: the same zone from the start. Upgrades stay, money earned here doesn't. */
export const again = (s: Save): Save => ({ ...fresh(s.seed), cash: Math.min(s.cash, s.cash0), cash0: Math.min(s.cash, s.cash0), slots: s.slots, ups: s.ups });
export const price = (s: Save, id: UpgradeId): number | null => (s.ups[id] < 3 ? PRICES[s.ups[id]] : null);
export function buy(s: Save, id: UpgradeId): boolean {
  const cost = price(s, id);
  if (cost === null || cost > s.cash) return false;
  s.cash -= cost;
  s.ups[id]++;
  return true;
}

const KEY = 'apache-thunder.campaigns';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** Broken or outdated saves are left out, never repaired by guessing. */
export function readAll(store: Store): Save[] {
  try {
    const l = JSON.parse(store.getItem(KEY) ?? '[]') as Save[];
    return Array.isArray(l) ? l.filter((s) => s && s.rules === RULES && typeof s.seed === 'string' && Array.isArray(s.dead) && Array.isArray(s.jobs) && Array.isArray(s.slots) && s.slots.length === 4 && s.slots.every((k) => k in SLOTS) && s.ups && Object.keys(none()).every((k) => s.ups[k as UpgradeId] >= 0 && s.ups[k as UpgradeId] <= 3) && s.lives > 0 && ['string', 'undefined'].includes(typeof s.felled)) : [];
  } catch {
    return [];
  }
}
/** One campaign per map. The twelve played last are kept. */
export function write(store: Store, s: Save): boolean {
  try {
    const l = [structuredClone(s), ...readAll(store).filter((q) => q.seed !== s.seed)].slice(0, 12);
    store.setItem(KEY, JSON.stringify(l));
    return true;
  } catch {
    return false;
  }
}
