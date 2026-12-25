/**
 * Upgrade catalog (SPEC §7.2).
 *
 * Each upgrade is a tier ladder: `values[tier]` is the effective stat at that
 * tier and `costs[tier]` is the price to reach tier+1, so
 * `values.length === costs.length + 1` (tier 0 is the free baseline).
 *
 * All SPEC §7.2 ids are sold once their consuming system exists. Dual-lock,
 * radar, warning receiver, and flares unlock with the M6 HUD/audio systems.
 */

export const UPGRADE_IDS = [
  'airframe.maxArmor',
  'airframe.armorRegen',
  'airframe.collisionResist',
  'engine.topSpeed',
  'engine.acceleration',
  'engine.fuelCapacity',
  'engine.fuelEfficiency',
  'chaingun.fireRate',
  'chaingun.damage',
  'chaingun.capacity',
  'chaingun.spread',
  'rockets.salvoSize',
  'rockets.splashRadius',
  'rockets.capacity',
  'rockets.reload',
  'missiles.lockSpeed',
  'missiles.damage',
  'missiles.capacity',
  'missiles.dualLock',
  'systems.radarRange',
  'systems.missileWarning',
  'systems.flares',
  'systems.cargo',
] as const;

export type UpgradeId = (typeof UPGRADE_IDS)[number];

export const UPGRADE_CATEGORIES = [
  'airframe',
  'engine',
  'chaingun',
  'rockets',
  'missiles',
  'systems',
] as const;

export type UpgradeCategory = (typeof UPGRADE_CATEGORIES)[number];

export interface UpgradeDef {
  id: UpgradeId;
  category: UpgradeCategory;
  label: string;
  /** Short explanation of what the tier does, shown in the shop. */
  detail: string;
  /** Effective stat per tier; index 0 is the unpurchased baseline. */
  values: readonly number[];
  /** Price to advance from tier i to tier i+1. */
  costs: readonly number[];
  /** How to render the value in the shop. */
  format: 'flat' | 'percent' | 'inverseRate' | 'multiplier';
}

/** Only upgrades with a live consumer. See SCOPE NOTE above. */
export const SHOP_CATALOG: readonly UpgradeDef[] = [
  {
    id: 'airframe.maxArmor',
    category: 'airframe',
    label: 'Hull Plating',
    detail: 'Maximum armor',
    // Tier 0 raised from 100: defended POIs stack several turrets, and 100
    // armour gave an unupgraded player under two seconds inside one.
    values: [140, 185, 235, 300],
    costs: [900, 2200, 4800],
    format: 'flat',
  },
  {
    id: 'airframe.armorRegen',
    category: 'airframe',
    label: 'Field Repair',
    detail: 'Armor regenerated per second',
    values: [0, 0.6, 1.4, 2.6],
    costs: [1200, 2800, 6000],
    format: 'flat',
  },
  {
    id: 'engine.topSpeed',
    category: 'engine',
    label: 'Rotor Pitch',
    detail: 'Top speed',
    values: [640, 705, 775, 850],
    costs: [800, 1900, 4200],
    format: 'flat',
  },
  {
    id: 'airframe.collisionResist',
    category: 'airframe',
    label: 'Impact Bracing',
    detail: 'Collision damage absorbed',
    values: [0, 0.3, 0.55, 0.75],
    costs: [650, 1600, 3500],
    format: 'percent',
  },
  {
    id: 'engine.fuelCapacity',
    category: 'engine',
    label: 'Tank Capacity',
    detail: 'Maximum fuel',
    values: [100, 130, 165, 205],
    costs: [700, 1600, 3600],
    format: 'flat',
  },
  {
    id: 'engine.fuelEfficiency',
    category: 'engine',
    label: 'Fuel Economy',
    detail: 'Burn rate',
    values: [1, 0.88, 0.76, 0.64],
    costs: [850, 2000, 4400],
    format: 'percent',
  },
  {
    id: 'chaingun.fireRate',
    category: 'chaingun',
    label: 'Feed Motor',
    detail: 'Rounds per second',
    values: [0.085, 0.072, 0.061, 0.052],
    costs: [600, 1500, 3400],
    format: 'inverseRate',
  },
  {
    id: 'chaingun.damage',
    category: 'chaingun',
    label: 'Tungsten Rounds',
    detail: 'Damage per round',
    values: [7, 9, 11.5, 14.5],
    costs: [700, 1700, 3800],
    format: 'flat',
  },
  {
    id: 'chaingun.capacity',
    category: 'chaingun',
    label: 'Ammo Drum',
    detail: 'Rounds carried',
    values: [1200, 1600, 2100, 2700],
    costs: [400, 950, 2100],
    format: 'flat',
  },
  {
    id: 'chaingun.spread',
    category: 'chaingun',
    label: 'Barrel Shroud',
    detail: 'Spread',
    values: [0.05, 0.04, 0.03, 0.02],
    costs: [500, 1200, 2700],
    format: 'percent',
  },
  {
    id: 'rockets.salvoSize',
    category: 'rockets',
    label: 'Pod Linkage',
    detail: 'Rockets per salvo',
    values: [2, 3, 4],
    costs: [1400, 3600],
    format: 'flat',
  },
  {
    id: 'rockets.splashRadius',
    category: 'rockets',
    label: 'Frag Sleeve',
    detail: 'Splash radius',
    values: [115, 140, 170, 205],
    costs: [800, 1900, 4200],
    format: 'flat',
  },
  {
    id: 'rockets.capacity',
    category: 'rockets',
    label: 'Rocket Racks',
    detail: 'Rockets carried',
    values: [76, 100, 130, 168],
    costs: [500, 1200, 2700],
    format: 'flat',
  },
  {
    id: 'rockets.reload',
    category: 'rockets',
    label: 'Autoloader',
    detail: 'Salvos per second',
    values: [0.55, 0.47, 0.4, 0.34],
    costs: [700, 1700, 3800],
    format: 'inverseRate',
  },
  {
    id: 'missiles.lockSpeed',
    category: 'missiles',
    label: 'Seeker Optics',
    detail: 'Lock time',
    values: [0.55, 0.44, 0.34, 0.25],
    costs: [900, 2100, 4600],
    format: 'percent',
  },
  {
    id: 'missiles.damage',
    category: 'missiles',
    label: 'Tandem Warhead',
    detail: 'Damage per missile',
    values: [220, 280, 355, 450],
    costs: [1100, 2600, 5600],
    format: 'flat',
  },
  {
    id: 'missiles.dualLock',
    category: 'missiles',
    label: 'Dual Seeker',
    detail: 'Simultaneous missile locks',
    values: [1, 2],
    costs: [4200],
    format: 'flat',
  },
  {
    id: 'systems.radarRange',
    category: 'systems',
    label: 'Search Radar',
    detail: 'Minimap reveal radius',
    values: [1800, 2400, 3100, 3900],
    costs: [900, 2100, 4600],
    format: 'flat',
  },
  {
    id: 'systems.missileWarning',
    category: 'systems',
    label: 'RWR Suite',
    detail: 'Incoming missile warning range',
    values: [0, 1400, 1900, 2500],
    costs: [1100, 2500, 5400],
    format: 'flat',
  },
  {
    id: 'systems.flares',
    category: 'systems',
    label: 'Flare Dispenser',
    detail: 'Flares carried',
    values: [0, 6, 10, 16],
    costs: [1300, 2800, 6000],
    format: 'flat',
  },
  {
    id: 'systems.cargo',
    category: 'systems',
    label: 'Cargo Hooks',
    detail: 'Loot value',
    values: [1, 1.2, 1.45, 1.75],
    costs: [1000, 2400, 5200],
    format: 'multiplier',
  },
];

const BY_ID = new Map<UpgradeId, UpgradeDef>(SHOP_CATALOG.map((def) => [def.id, def]));

export function upgradeDef(id: UpgradeId): UpgradeDef | undefined {
  return BY_ID.get(id);
}

/** Highest tier index a player can reach for an upgrade. */
export function maxTier(def: UpgradeDef): number {
  return def.values.length - 1;
}

/** Effective stat value at `tier`, clamped into the ladder. */
export function valueAtTier(def: UpgradeDef, tier: number): number {
  const index = Math.max(0, Math.min(maxTier(def), tier));
  return def.values[index] ?? (def.values[0] as number);
}

/** Price to advance past `tier`, or null when already maxed. */
export function costToUpgrade(def: UpgradeDef, tier: number): number | null {
  if (tier >= maxTier(def)) return null;
  return def.costs[tier] ?? null;
}
