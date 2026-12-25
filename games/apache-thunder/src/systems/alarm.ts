/**
 * Alert propagation (SPEC §6.3).
 *
 * Watchtowers and radar stations do not shoot; they make everything around them
 * more dangerous. A spotter that sees the player raises a timed alarm over an
 * area, which wakes units that have no line of sight of their own. Radar
 * additionally tightens nearby enemy aim.
 *
 * Alarms are a small, bounded list of circles rather than per-unit messaging, so
 * cost does not grow with roster size.
 */

interface Alarm {
  x: number;
  y: number;
  radius: number;
  /** Seconds remaining. */
  ttl: number;
  /** True when raised by a radar station, which also improves accuracy. */
  radar: boolean;
}

/** How long an alarm keeps units awake after the last sighting. */
const ALARM_TTL = 9;

/** Spread multiplier applied to units inside a radar footprint. */
const RADAR_ACCURACY_SCALE = 0.55;

export class AlarmNetwork {
  private readonly alarms: Alarm[] = [];

  get activeCount(): number {
    return this.alarms.length;
  }

  /**
   * Raises or refreshes an alarm. Repeated calls from the same spotter refresh
   * the existing circle instead of stacking duplicates.
   */
  raise(x: number, y: number, radius: number, radar: boolean): void {
    for (const alarm of this.alarms) {
      if (alarm.x === x && alarm.y === y && alarm.radar === radar) {
        alarm.radius = radius;
        alarm.ttl = ALARM_TTL;
        return;
      }
    }
    this.alarms.push({ x, y, radius, ttl: ALARM_TTL, radar });
  }

  update(dt: number): void {
    for (let i = this.alarms.length - 1; i >= 0; i--) {
      const alarm = this.alarms[i];
      if (!alarm) continue;
      alarm.ttl -= dt;
      if (alarm.ttl <= 0) this.alarms.splice(i, 1);
    }
  }

  /** True when a point is inside any live alarm. */
  isAlerted(x: number, y: number): boolean {
    for (const alarm of this.alarms) {
      const dx = x - alarm.x;
      const dy = y - alarm.y;
      if (dx * dx + dy * dy <= alarm.radius * alarm.radius) return true;
    }
    return false;
  }

  /**
   * Spread multiplier for a shooter at a point: below 1 inside radar cover
   * (SPEC §6.2 "increases enemy accuracy in radius").
   */
  accuracyScale(x: number, y: number): number {
    for (const alarm of this.alarms) {
      if (!alarm.radar) continue;
      const dx = x - alarm.x;
      const dy = y - alarm.y;
      if (dx * dx + dy * dy <= alarm.radius * alarm.radius) return RADAR_ACCURACY_SCALE;
    }
    return 1;
  }

  clear(): void {
    this.alarms.length = 0;
  }
}
