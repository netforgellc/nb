/**
 * Mission catalog (SPEC §8).
 *
 * Missions are discovered by flying near a POI; the POI's kind decides which
 * mission it offers. Selection is deterministic from the POI id, so the same
 * seed always presents the same contract at the same place.
 */

import type { StructureId } from './structures';
import type { UnitId } from './units';
import type { PoiKind } from '@/world/pois';

export type MissionKind =
  /** Level a specific structure. */
  | 'destroy'
  /** Kill a marked vehicle before it escapes. */
  | 'assassinate'
  /** Free POWs and fly them home. */
  | 'rescue'
  /** Stop N convoy vehicles before they reach their destination. */
  | 'convoy'
  /** Keep a friendly vehicle alive until it reaches safety. */
  | 'escort'
  /** Loiter within range of a target under fire. */
  | 'recon'
  /** Drop a bridge. */
  | 'sabotage'
  /** Hold a point against waves. */
  | 'defend';

export interface MissionDef {
  kind: MissionKind;
  title: string;
  /**
   * Objective line shown in the tracker. Prose only — the tracker draws the
   * tally as a progress bar, so embedding a count here would duplicate it.
   */
  objective: string;
  /** Base payout on completion. */
  reward: number;
  /** Reputation change on completion. */
  reputation: number;
  /** Seconds allowed, or 0 for untimed. */
  timeLimit: number;
  /** Objective count required. */
  required: number;
  /** Structure that must die, for `destroy`/`sabotage`. */
  targetStructure?: StructureId;
  /** Unit that must die, for `assassinate`. */
  targetUnit?: UnitId;
  /** Seconds inside the radius, for `recon`/`defend`. */
  holdSeconds?: number;
  /** Radius the player must stay within, for `recon`. */
  holdRadius?: number;
}

export const MISSIONS: Readonly<Record<MissionKind, MissionDef>> = {
  destroy: {
    kind: 'destroy',
    title: 'PRECISION STRIKE',
    objective: 'Destroy the marked installation',
    reward: 1400,
    reputation: 2,
    timeLimit: 0,
    required: 1,
  },
  assassinate: {
    kind: 'assassinate',
    title: 'DECAPITATION',
    objective: 'Destroy the fleeing commander',
    reward: 1100,
    reputation: 2,
    timeLimit: 75,
    required: 1,
    targetUnit: 'jeep',
  },
  rescue: {
    kind: 'rescue',
    title: 'PRISONER RECOVERY',
    objective: 'Clear the guards, collect POWs, return to base',
    reward: 1800,
    reputation: 6,
    timeLimit: 0,
    required: 3,
  },
  convoy: {
    kind: 'convoy',
    title: 'CONVOY INTERDICTION',
    objective: 'Destroy convoy vehicles before they escape',
    reward: 1600,
    reputation: 3,
    timeLimit: 110,
    required: 3,
  },
  escort: {
    kind: 'escort',
    title: 'RELIEF COLUMN',
    objective: 'Keep the aid truck alive until it reaches safety',
    reward: 1500,
    reputation: 5,
    timeLimit: 0,
    required: 1,
  },
  recon: {
    kind: 'recon',
    title: 'PHOTO RECON',
    objective: 'Hold position over the target',
    reward: 900,
    reputation: 2,
    timeLimit: 90,
    required: 1,
    holdSeconds: 12,
    holdRadius: 420,
  },
  sabotage: {
    kind: 'sabotage',
    title: 'SEVER THE ROUTE',
    objective: 'Drop the bridge span',
    reward: 1250,
    reputation: 3,
    timeLimit: 0,
    required: 1,
    targetStructure: 'bridge',
  },
  defend: {
    kind: 'defend',
    title: 'HOLD THE LINE',
    objective: 'Hold the position',
    reward: 1700,
    reputation: 4,
    timeLimit: 0,
    required: 1,
    holdSeconds: 45,
    holdRadius: 700,
  },
};

/**
 * Mission kinds each POI kind can offer. The concrete choice is drawn from the
 * POI's own hash, so it is stable per seed.
 */
export const MISSION_OPTIONS: Readonly<Record<PoiKind, readonly MissionKind[]>> = {
  supplyDepot: ['destroy'],
  garrison: ['convoy'],
  radarStation: ['recon'],
  airDefence: ['destroy'],
  powCamp: ['rescue'],
  outpost: ['assassinate', 'defend'],
  armorColumn: ['convoy'],
  village: ['escort'],
  harbour: ['recon'],
  crossing: ['sabotage'],
};

/** Structure a `destroy` mission targets at a given POI kind. */
export const DESTROY_TARGET: Readonly<Partial<Record<PoiKind, StructureId>>> = {
  supplyDepot: 'fuelDepot',
  garrison: 'enemyHq',
  radarStation: 'radarTower',
  airDefence: 'samSite',
};
