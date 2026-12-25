import type { World } from '../core/World';

const PLAYER_COLOUR = '#ffb627';
const RIVAL_COLOUR = '#e4572e';
const GOLDEN_COLOUR = '#ffd23f';
const DANGER_EDGE = '#b23a48';

/**
 * Circular minimap drawn to a 2D canvas inside the DOM HUD.
 *
 * Canvas rather than a Pixi layer: it belongs to the overlay, updates at HUD rate, and stays
 * crisp on any DPR without entering the world transform. Bezel art is CSS behind the canvas.
 */
export class Minimap {
  private readonly context: CanvasRenderingContext2D;
  private readonly size: number;

  /** `size` is the drawing resolution in CSS pixels; the stylesheet decides how big it shows. */
  constructor(canvas: HTMLCanvasElement, size = 116) {
    const dpr = window.devicePixelRatio || 1;
    this.size = size;
    canvas.width = size * dpr;
    canvas.height = size * dpr;

    const context = canvas.getContext('2d');
    if (context === null) throw new Error('Minimap needs a 2D canvas context');
    context.scale(dpr, dpr);
    this.context = context;
  }

  draw(world: World, playerId: number): void {
    const { context, size } = this;
    const radius = size / 2;
    const arena = world.config.arenaRadius;
    const scale = radius / arena;

    context.clearRect(0, 0, size, size);

    const player = world.dogs.get(playerId);
    const nearWall =
      player !== undefined && Math.hypot(player.x, player.y) > arena - 400 && player.alive;

    // The bezel art already draws the ring; it only turns red when the lethal wall is close.
    if (nearWall) {
      context.beginPath();
      context.arc(radius, radius, radius - 2, 0, Math.PI * 2);
      context.strokeStyle = DANGER_EDGE;
      context.lineWidth = 4;
      context.stroke();
    }

    // Golden dogs are worth crossing the arena for, so they get a map ping.
    for (const pickup of world.pickups) {
      if (!pickup.active || pickup.kind !== 'golden') continue;
      context.beginPath();
      context.arc(radius + pickup.x * scale, radius + pickup.y * scale, 2.5, 0, Math.PI * 2);
      context.fillStyle = GOLDEN_COLOUR;
      context.fill();
    }

    for (const dog of world.dogs.values()) {
      if (!dog.alive) continue;
      const isPlayer = dog.id === playerId;
      // Dot size tracks length, so a threat reads as big before you meet it.
      const dot = isPlayer ? 4 : Math.min(5, 1.6 + dog.length / 60);
      context.beginPath();
      context.arc(radius + dog.x * scale, radius + dog.y * scale, dot, 0, Math.PI * 2);
      context.fillStyle = isPlayer ? PLAYER_COLOUR : RIVAL_COLOUR;
      context.fill();
      if (isPlayer) {
        context.strokeStyle = '#3a2a1a';
        context.lineWidth = 1.5;
        context.stroke();
      }
    }
  }
}
