import { Container, Sprite, Texture } from 'pixi.js';
import type { Rng } from '../core/rng';

const MAX_PARTICLES = 400;

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  spin: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  drag: number;
}

export type BurstKind =
  'bite' | 'biteGolden' | 'powerUpGood' | 'powerUpBad' | 'boost' | 'tierUp' | 'death';

/**
 * Fixed-capacity particle pool.
 *
 * Sprites are created once and reused; a burst that would exceed the cap is truncated rather
 * than growing the pool, so a chaotic moment cannot spike allocation mid-round (SPEC §17).
 */
export class ParticleFx {
  readonly container = new Container();

  private readonly pool: Particle[] = [];
  private active = 0;
  private reducedMotion = false;

  get activeCount(): number {
    return this.active;
  }

  get pooled(): number {
    return this.pool.length;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  /** Spawn a burst. `rng` keeps scatter reproducible for a seeded round. */
  burst(kind: BurstKind, x: number, y: number, rng: Rng, scale = 1): void {
    switch (kind) {
      case 'bite':
        this.emit('env_bite_burst', 6, x, y, rng, {
          speed: 90,
          life: 0.32,
          size: 14 * scale,
          endSize: 3,
        });
        break;
      case 'biteGolden':
        this.emit('env_burst_golden', 10, x, y, rng, {
          speed: 150,
          life: 0.55,
          size: 22 * scale,
          endSize: 4,
        });
        break;
      case 'powerUpGood':
        this.emit('env_burst_positive', 8, x, y, rng, {
          speed: 140,
          life: 0.45,
          size: 20 * scale,
          endSize: 4,
        });
        break;
      case 'powerUpBad':
        this.emit('env_burst_danger', 7, x, y, rng, {
          speed: 120,
          life: 0.5,
          size: 20 * scale,
          endSize: 5,
        });
        break;
      case 'boost':
        this.emit('env_boost_particle', 1, x, y, rng, {
          speed: 40,
          life: 0.28,
          size: 18 * scale,
          endSize: 30 * scale,
        });
        break;
      case 'tierUp':
        this.emit('env_tier_up_ring', 1, x, y, rng, {
          speed: 0,
          life: 0.5,
          size: 40 * scale,
          endSize: 190 * scale,
        });
        this.emit('env_death_confetti', 12, x, y, rng, {
          speed: 210,
          life: 0.8,
          size: 20 * scale,
          endSize: 8,
        });
        break;
      case 'death':
        this.emit('env_death_confetti', 26, x, y, rng, {
          speed: 260,
          life: 1.1,
          size: 26 * scale,
          endSize: 10,
        });
        break;
    }
  }

  private emit(
    frame: string,
    count: number,
    x: number,
    y: number,
    rng: Rng,
    shape: { speed: number; life: number; size: number; endSize: number },
  ): void {
    const emitCount = this.reducedMotion ? Math.min(count, 3) : count;
    for (let index = 0; index < emitCount; index += 1) {
      const particle = this.take();
      if (particle === undefined) return;

      const angle = rng.next() * Math.PI * 2;
      const speed = shape.speed * (0.55 + rng.next() * 0.65);
      particle.sprite.texture = Texture.from(frame);
      particle.sprite.visible = true;
      particle.sprite.alpha = 1;
      particle.sprite.position.set(x, y);
      particle.sprite.rotation = rng.next() * Math.PI * 2;
      particle.vx = Math.cos(angle) * speed;
      particle.vy = Math.sin(angle) * speed;
      particle.spin = rng.spread(6);
      particle.life = 0;
      particle.maxLife = shape.life * (0.8 + rng.next() * 0.4);
      particle.startScale = shape.size;
      particle.endScale = shape.endSize;
      particle.drag = 2.6;
      this.applyShape(particle, 0);
    }
  }

  private take(): Particle | undefined {
    if (this.active < this.pool.length) {
      const reused = this.pool[this.active];
      this.active += 1;
      return reused;
    }
    if (this.pool.length >= MAX_PARTICLES) return undefined;

    const sprite = new Sprite();
    sprite.anchor.set(0.5);
    this.container.addChild(sprite);
    const particle: Particle = {
      sprite,
      vx: 0,
      vy: 0,
      spin: 0,
      life: 0,
      maxLife: 1,
      startScale: 1,
      endScale: 1,
      drag: 2.6,
    };
    this.pool.push(particle);
    this.active += 1;
    return particle;
  }

  private applyShape(particle: Particle, progress: number): void {
    const size = particle.startScale + (particle.endScale - particle.startScale) * progress;
    const width = particle.sprite.texture.width || 1;
    particle.sprite.scale.set(size / width);
    particle.sprite.alpha = 1 - progress * progress;
  }

  update(dt: number): void {
    for (let index = 0; index < this.active; index += 1) {
      const particle = this.pool[index];
      if (particle === undefined) continue;

      particle.life += dt;
      if (particle.life >= particle.maxLife) {
        // Swap the dead particle past the active window so the pool stays contiguous.
        particle.sprite.visible = false;
        this.active -= 1;
        const last = this.pool[this.active];
        if (last !== undefined && this.active !== index) {
          this.pool[index] = last;
          this.pool[this.active] = particle;
          index -= 1;
        }
        continue;
      }

      const decay = Math.exp(-particle.drag * dt);
      particle.vx *= decay;
      particle.vy *= decay;
      particle.sprite.x += particle.vx * dt;
      particle.sprite.y += particle.vy * dt;
      particle.sprite.rotation += particle.spin * dt;
      this.applyShape(particle, particle.life / particle.maxLife);
    }
  }

  clear(): void {
    for (const particle of this.pool) particle.sprite.visible = false;
    this.active = 0;
  }
}
