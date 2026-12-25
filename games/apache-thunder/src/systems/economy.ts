/**
 * Player progression: cash, reputation, upgrade tiers, and persistence
 * (SPEC §7, PLAN M3).
 *
 * Owns the save record and is the only writer to it, so there is exactly one
 * place where progress can drift from what is on disk. Derived stats are cached
 * and recomputed on purchase.
 */

import { Save, createSave, type SaveV1 } from '@/core/save';
import { costToUpgrade, maxTier, upgradeDef, type UpgradeId } from '@/data/upgrades';
import { deriveStats, type PlayerStats } from './playerStats';

export class Economy {
  private state: SaveV1;
  private cachedStats: PlayerStats;

  constructor(seed: number) {
    const loaded = Save.load();
    // A save from another seed still carries valid progression; keep the money
    // and upgrades, retarget the world.
    this.state = loaded ?? createSave(seed);
    this.state.seed = seed;
    this.cachedStats = deriveStats(this.state.upgrades);
  }

  get cash(): number {
    return this.state.cash;
  }

  get reputation(): number {
    return this.state.reputation;
  }

  get stats(): PlayerStats {
    return this.cachedStats;
  }

  get discovered(): readonly number[] {
    return this.state.discovered;
  }

  tierOf(id: UpgradeId): number {
    return this.state.upgrades[id] ?? 0;
  }

  /** Bounty from destroying a unit or structure. */
  addKill(bounty: number): void {
    this.state.cash += Math.round(bounty);
    this.persist();
  }


  /** Lump-sum contract payout. Missions are not cargo loot and get no multiplier. */
  addMissionReward(reward: number): void {
    this.state.cash += Math.round(reward);
    this.persist();
  }
  /** Loot value, scaled by the cargo upgrade (SPEC §7.2 systems.cargo). */
  addLoot(base: number): number {
    const value = Math.round(base * this.cachedStats.cargoMultiplier);
    this.state.cash += value;
    this.persist();
    return value;
  }

  adjustReputation(delta: number): void {
    this.state.reputation += delta;
    this.persist();
  }

  /** Records a newly scouted POI for the minimap (M6 consumer). */
  discover(poiId: number): void {
    if (this.state.discovered.includes(poiId)) return;
    this.state.discovered.push(poiId);
    this.persist();
  }

  /** Price of the next tier, or null when maxed or unknown. */
  priceOf(id: UpgradeId): number | null {
    const def = upgradeDef(id);
    if (!def) return null;
    return costToUpgrade(def, this.tierOf(id));
  }

  canAfford(id: UpgradeId): boolean {
    const price = this.priceOf(id);
    return price !== null && this.state.cash >= price;
  }

  /**
   * Buys the next tier. Returns false (changing nothing) when maxed or when the
   * player cannot pay, so callers never need to pre-validate.
   */
  purchase(id: UpgradeId): boolean {
    const def = upgradeDef(id);
    if (!def) return false;

    const tier = this.tierOf(id);
    if (tier >= maxTier(def)) return false;

    const price = costToUpgrade(def, tier);
    if (price === null || this.state.cash < price) return false;

    this.state.cash -= price;
    this.state.upgrades[id] = tier + 1;
    this.cachedStats = deriveStats(this.state.upgrades);
    this.persist();
    return true;
  }

  private persist(): void {
    Save.write(this.state);
  }
}
