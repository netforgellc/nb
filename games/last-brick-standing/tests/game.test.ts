import { describe, expect, it } from 'vitest';
import type { Block } from '../src/structure';
import { COLLAR, CRACKS, groupOf, KEY, LINKS, RIB_HITS, type Crane, type Furnace, type Gatehouse, type Organ } from '../src/boss';
import { HALF, meet, stepFalling } from '../src/fall';
import { LOWER, MOST, BALL, Game, STEP } from '../src/game';
import { design, floorOf } from '../src/tower';
import { COLUMNS, build, columnX, NAMES, TRIAL, W } from '../src/level';
import { unsupported, type Power } from '../src/structure';
import { Mood } from '../src/mood';
import { Replay } from '../src/replay';
import { caught } from '../tools/catching';
import { play } from './bot';

describe('the castle stands', () => {
  it.each(NAMES.map((n, i) => [n, i] as const))('%s: nothing falls before it is hit', (_, i) => {
    const { blocks, chains } = build(i);
    expect(unsupported(blocks, chains)).toEqual([]);
    const g = new Game(build(i));
    for (let n = 0; n < 600; n++) g.step();
    // The gate of the Gatehouse slides, and its cannonballs wait to be fired
    const waits = (b: Block) => b.state === 'gone' && (b.part === 'gate' || b.part === 'pull' || b.part === 'shot' || b.part === 'icicle');
    expect(g.blocks.every((b) => b.state === 'up' || waits(b))).toBe(true);
  });

  it.each(NAMES.map((n, i) => [n, i] as const))('%s: blocks touch but never overlap, and chains hang from the wall', (_, i) => {
    const { blocks, chains } = build(i);
    for (const a of blocks)
      for (const b of blocks) {
        // The parts of the dome are meant to cross each other
        const m = a.id < b.id && !(a.part && b.part) ? meet(a, b) : null;
        if (m) expect(Math.max(...m.points.map((p) => p[2])), `${a.id} and ${b.id}`).toBeLessThan(0.03);
      }
    for (const c of chains) expect(c.from?.set).toBe(true);
  });

  it('has a hanging section that comes down with either chain, or with the stone a chain hangs from', () => {
    const { blocks, chains } = build(TRIAL);
    for (const c of chains) {
      expect(unsupported(blocks, chains, c)).toHaveLength(13);
      expect(c.from?.set).toBe(true);
    }
    // The wall itself stays up whatever is missing
    expect(unsupported(blocks, chains, blocks[20])).toEqual([]);
  });

  it('never leaves anything floating, whichever piece goes', () => {
    const size = build(TRIAL).blocks.length;
    for (let i = 0; i < size; i++) {
      const { blocks, chains } = build(TRIAL);
      blocks[i].state = 'gone';
      for (const c of chains) if (c.from === blocks[i] || c.block === blocks[i]) c.state = 'gone';
      for (const b of unsupported(blocks, chains)) b.state = 'gone';
      for (const b of blocks) {
        if (b.state !== 'up' || b.set) continue;
        const under = blocks.some(
          (c) => c.state === 'up' && Math.abs(b.y - b.h / 2 - c.y - c.h / 2) < 0.06 && Math.abs(b.x - c.x) < (b.w + c.w) / 2 - 0.02,
        );
        expect(under || chains.some((c) => c.block === b), `block ${b.id} without ${i}`).toBe(true);
      }
    }
  });
});

const recheck = (g: Game) => ((g as unknown as { check: boolean }).check = true);
const run = (g: Game, s: number) => {
  for (let i = 0; i < s / STEP; i++) g.step();
};

describe('the hanging section', () => {
  it('comes down with everything on it, breaks some of the wall, and adds it all to the streak', () => {
    const g = new Game(build(TRIAL));
    const loose = g.blocks.filter((b) => !b.set);
    g.chains[0].state = 'gone';
    recheck(g);
    run(g, 9);
    expect(loose.every((b) => b.state === 'gone')).toBe(true);
    expect(g.streak).toBeGreaterThan(loose.length);
    expect(g.blocks.filter((b) => b.state === 'fall')).toEqual([]);
  });
});

describe('streaks and speed', () => {
  /** Break one block with the ball, from right below it. Starts at the bottom, far from the platform. */
  const hit = (g: Game) => {
    const b = g.blocks.filter((q) => q.state === 'up' && q.set && q.hp === 1).at(-1)!;
    Object.assign(g.ball, { x: b.x, y: b.y - b.h / 2 - BALL - 0.02, vx: 0, vy: 9, curve: 0 });
    const had = g.streak;
    while (g.streak === had) g.step();
  };

  it('each block in a row is worth more than the one before', () => {
    const g = new Game(build(TRIAL));
    g.launch();
    for (let i = 0; i < 4; i++) hit(g);
    expect(g.streak).toBe(4);
    expect(g.score).toBe(10 + 20 + 30 + 40);
  });

  it('a new ball gets time before the last few blocks let go', () => {
    const g = new Game(build(0, 'sss'));
    g.launch();
    Object.assign(g.ball, { x: 4, y: 3, vx: 0, vy: 9 });
    run(g, 1.5);
    expect(g.left).toBe(3);
  });

  it('gets nearly twice as fast behind the wall, and wears off by itself', () => {
    const g = new Game(build(TRIAL));
    g.launch();
    const normal = g.speedOf(g.ball);
    for (let i = 0; i < 18; i++) hit(g);
    expect(g.speedOf(g.ball)).toBeGreaterThan(normal * 1.75);
    expect(g.speedOf(g.ball)).toBeLessThan(normal * 1.95);
    for (let i = 0; i < 6 / STEP; i++) {
      // Out of reach of the blocks, going up
      Object.assign(g.ball, { x: 4.2, y: 4, vx: 0, vy: 9 });
      g.step();
    }
    expect(g.speedOf(g.ball)).toBeLessThan(normal * 1.05);
  });

  it('eases off on the way back to the bat, but is still faster than normal', () => {
    const g = new Game(build(TRIAL));
    g.launch();
    const normal = g.speedOf(g.ball);
    Object.assign(g.ball, { x: 0, y: 7.4, vx: 0, vy: -9, heat: 1, cold: 0, streak: 12 });
    g.want = 0;
    while (g.batHits === 0) g.step();
    expect(g.streak).toBe(0);
    expect(g.speedOf(g.ball)).toBeGreaterThan(normal * 1.2);
    expect(g.speedOf(g.ball)).toBeLessThan(normal * 1.4);
  });

  it('losing the ball ends both', () => {
    const g = new Game(build(TRIAL));
    g.launch();
    for (let i = 0; i < 8; i++) hit(g);
    Object.assign(g.ball, { x: g.bat.x + 3, y: 0, vx: 0, vy: -9 });
    while (g.phase === 'play') g.step();
    expect([g.streak, g.ball.heat, g.lives]).toEqual([0, 0, 2]);
  });
});

/** A wall drawn for one test, with the ball right below one column of it, flying up. */
const shoot = (wall: string, column: number, power?: Power) => {
  const g = new Game(build(0, wall));
  g.launch();
  if (power) g.give(power);
  Object.assign(g.ball, { x: columnX(column), y: 5, vx: 0, vy: 12, curve: 0 });
  return g;
};
const standing = (g: Game) => g.blocks.filter((b) => b.state === 'up').length;

describe('materials', () => {
  it('glass does not stop the ball', () => {
    const g = shoot('gggg\ngggg\ngggg', 1);
    run(g, 1.1);
    expect(standing(g)).toBeLessThanOrEqual(9);
    expect(g.ball.y).toBeGreaterThan(10);
  });

  it('cracks run through ice, but not into anything else', () => {
    const g = shoot('iiis\niiis\niii.', 0);
    run(g, 2.2);
    expect(g.blocks.filter((b) => b.kind === 'ice' && b.state === 'up')).toEqual([]);
    expect(g.best).toBeGreaterThanOrEqual(9);
  });

  it('steel takes three hits and hard stone two', () => {
    for (const [c, hits] of [['S', 3], ['H', 2], ['s', 1]] as const) {
      const g = shoot(c, 0);
      let n = 0;
      for (let i = 0; i < 3000 && standing(g); i++) {
        g.step();
        for (const h of g.happened.splice(0)) if (h.t === 'hit') n++;
        if (g.ball.vy < 0) Object.assign(g.ball, { x: columnX(0), y: 10, vx: 0, vy: 12 });
      }
      expect(n, c).toBe(hits);
    }
  });
});

describe('the Great Dome', () => {
  const dome = () => new Game(build(NAMES.indexOf('The Great Dome')));
  const part = (g: Game, p: string) => g.blocks.filter((b) => b.part === p);
  /** Hit a rib from the inside, as the ball would. */
  const hitRib = (g: Game, i: number) => {
    const b = part(g, 'rib')[i],
      had = b.hp;
    for (let n = 0; n < 400 && b.hp === had; n++) {
      if (n % 40 === 0) Object.assign(g.ball, { x: b.x - Math.sin(b.a) * 0.6, y: b.y + Math.cos(b.a) * 0.6, vx: Math.sin(b.a) * 9, vy: -Math.cos(b.a) * 9, curve: 0 });
      g.step();
    }
  };

  it('stands by itself, and its mirrors keep opening and closing', () => {
    const g = dome(),
      m = part(g, 'mirror')[5];
    const seen = Array.from({ length: 1200 }, () => (g.step(), m.a));
    expect(g.blocks.every((b) => b.state === 'up')).toBe(true);
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(1.3);
  });

  it('each rib brings down its own third, and the last one everything', () => {
    const g = dome();
    g.launch();
    for (let k = 0; k < RIB_HITS; k++) hitRib(g, 0);
    run(g, 1.2);
    expect(g.boss!.stage).toBe(1);
    expect(part(g, 'pane').filter((b) => b.third === 0 && b.state === 'up')).toEqual([]);
    expect(part(g, 'mirror').filter((b) => b.third === 2).every((b) => b.state === 'up')).toBe(true);
    expect(part(g, 'sill').every((b) => b.state === 'up')).toBe(true);
    for (const i of [2, 1]) for (let k = 0; k < RIB_HITS; k++) hitRib(g, i);
    run(g, 4);
    expect(g.blocks.filter((b) => b.part && b.state === 'up')).toEqual([]);
  });

  it('explosions and the wrecking ball need as many hits on a rib as the ball', () => {
    for (const p of ['blast', 'plough'] as const) {
      const g = dome();
      g.launch();
      g.give(p);
      hitRib(g, 1);
      expect(part(g, 'rib')[1].hp, p).toBe(RIB_HITS - 1);
    }
  });

  it('can be beaten without any power-ups', () => {
    let won = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const level = build(NAMES.indexOf('The Great Dome'));
      for (const b of level.blocks) b.gift = undefined;
      if (play(new Game(level), seed, 'in').phase === 'won') won++;
    }
    expect(won).toBeGreaterThanOrEqual(8);
  }, 240_000);
});

describe('the Log Crane', () => {
  const crane = () => {
    const g = new Game(build(NAMES.indexOf('The Log Crane')));
    g.launch();
    return { g, boss: g.boss as Crane, part: (p: string) => g.blocks.filter((b) => b.part === p) };
  };
  /** Keep the ball out of the way. */
  const idle = (g: Game, s: number, until = () => false) => {
    for (let i = 0; i < s / STEP && !until(); i++) {
      Object.assign(g.ball, { x: 0.6, y: 3, vx: 0, vy: 9 });
      g.step();
    }
  };
  const hitHoist = (g: Game) => {
    const h = g.blocks.find((b) => b.part === 'hoist')!;
    let n = 0;
    Object.assign(g.ball, { x: h.x + 0.7, y: h.y, vx: -11, vy: 1, curve: 0 });
    for (let i = 0; i < 20 && !n; i++) {
      g.step();
      n = g.happened.splice(0).filter((e) => e.t === 'hit' && e.block === h).length;
    }
    expect(n).toBe(1);
  };

  it('lifts logs and builds them into the holes in its tower, but not forever', () => {
    const { g, boss, part } = crane();
    for (const b of part('leg').slice(0, 6)) b.state = 'gone';
    idle(g, 30, () => boss.phase === 'back');
    expect(part('leg').filter((b) => b.state !== 'up')).toHaveLength(2);
    for (let k = 0; k < 8; k++) {
      for (const b of part('leg')) b.state = 'gone';
      idle(g, 30, () => boss.phase === 'build');
      idle(g, 30, () => boss.phase === 'back');
    }
    expect(part('leg').filter((b) => b.state === 'up')).toEqual([]);
    expect(g.phase).toBe('play');
  });

  it('drops its load after three hits on the hoist, but only while it carries one', () => {
    const { g, boss, part } = crane();
    hitHoist(g);
    expect([boss.stage, boss.grip]).toEqual([0, 3]);
    idle(g, 9, () => boss.phase === 'lift' && part('hoist')[0].h < 4);
    for (let k = 0; k < 3; k++) hitHoist(g);
    expect(boss.stage).toBe(1);
    expect(part('log').every((b) => b.state === 'fall')).toBe(true);
    idle(g, 4);
    expect(boss.lean).toBeGreaterThan(0.02);
    // And it comes back with new logs
    idle(g, 9, () => boss.phase === 'lift');
    expect(part('log').every((b) => b.state === 'up')).toBe(true);
    expect(boss.grip).toBe(3);
  });

  it('stays inside the field, and the third drop brings all of it down', () => {
    const { g, boss, part } = crane();
    for (let s = 0; s < 3; s++) {
      idle(g, 40, () => {
        for (const l of part('log')) if (l.state === 'up') expect(l.x + l.w / 2).toBeLessThan(HALF);
        return boss.phase === 'lift' && part('hoist')[0].h < 4;
      });
      for (let k = 0; k < 3; k++) hitHoist(g);
    }
    expect(boss.stage).toBe(3);
    idle(g, 9, () => g.phase === 'won');
    expect(g.phase).toBe('won');
  });

  it('can be beaten without any power-ups', () => {
    let won = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const level = build(NAMES.indexOf('The Log Crane'));
      for (const b of level.blocks) b.gift = undefined;
      if (play(new Game(level), seed, 'in').phase === 'won') won++;
    }
    expect(won).toBeGreaterThanOrEqual(8);
  }, 240_000);
});

describe('the Gatehouse', () => {
  const gatehouse = () => {
    const g = new Game(build(NAMES.indexOf('The Gatehouse')));
    g.launch();
    return { g, boss: g.boss as Gatehouse, part: (p: string) => g.blocks.filter((b) => b.part === p) };
  };
  /** Hold the ball in one place while time passes. */
  const wait = (g: Game, y: number, s: number, until = () => false) => {
    for (let i = 0; i < s / STEP && !until(); i++) {
      Object.assign(g.ball, { x: 0.3, y, vx: 0, vy: 9 });
      g.step();
    }
  };
  const cut = (g: Game, boss: Gatehouse, i: number) => {
    const pull = g.blocks.filter((b) => b.part === 'pull')[i];
    for (let k = 0; k < 40 && boss.hold[i] > 0; k++) {
      wait(g, 9.6, 12, () => boss.phase === 'closed' && pull.state === 'up');
      Object.assign(g.ball, { x: pull.x - Math.sign(pull.x) * 0.6, y: pull.y, vx: Math.sign(pull.x) * 12, vy: 1, curve: 0 });
      for (let n = 0; n < 6; n++) g.step();
    }
    expect(boss.hold[i]).toBe(0);
  };

  it('shuts the gate behind a ball that gets in, but never on top of one', () => {
    const { g, boss, part } = gatehouse(),
      gate = part('gate')[0];
    wait(g, 3, 1);
    expect([boss.phase, gate.state]).toEqual(['open', 'gone']);
    wait(g, 9.6, 1, () => boss.phase === 'closed');
    wait(g, 9.6, 0.1);
    expect(gate.state).toBe('up');
    expect(part('pull').every((b) => b.state === 'up')).toBe(true);
    wait(g, 3, 9, () => boss.phase === 'open');
    wait(g, 6.5, 9, () => boss.phase === 'closed');
    wait(g, 6.5, 0.5);
    expect(gate.state).toBe('gone');
  });

  it('fires at the bat, which stuns it and costs no life', () => {
    const { g } = gatehouse();
    g.want = 2;
    let stunned = false;
    wait(g, 3, 8, () => (stunned = g.bat.stun > 0));
    expect(stunned).toBe(true);
    expect(g.lives).toBe(3);
  });

  it('loses the gate with its second chain, and only then the keystone can break and bring down everything', () => {
    const { g, boss, part } = gatehouse(),
      key = part('key')[0],
      knock = () => {
        Object.assign(g.ball, { x: key.x, y: key.y - 0.9, vx: 0.4, vy: 12, curve: 0 });
        for (let n = 0; n < 6; n++) g.step();
      };
    knock();
    expect(boss.hold[2]).toBe(KEY);
    cut(g, boss, 0);
    expect([boss.stage, part('gate')[0].state === 'fall']).toEqual([1, false]);
    cut(g, boss, 1);
    expect(boss.stage).toBe(2);
    expect(part('gate')[0].state).toBe('fall');
    wait(g, 3, 4);
    for (let k = 0; k < KEY; k++) knock();
    expect(boss.stage).toBe(3);
    expect(g.blocks.some((b) => b.state === 'up')).toBe(false);
    wait(g, 3, 12, () => g.phase === 'won');
    expect(g.phase).toBe('won');
  });
});

describe('the Frozen Organ', () => {
  const organ = () => {
    const g = new Game(build(NAMES.indexOf('The Frozen Organ')));
    g.launch();
    return { g, boss: g.boss as Organ, part: (p: string) => g.blocks.filter((b) => b.part === p) };
  };
  /** Keep the ball out of the way, at the side. */
  const idle = (g: Game, s: number, until = () => false) => {
    for (let i = 0; i < s / STEP && !until(); i++) {
      Object.assign(g.ball, { x: 6.3, y: 4, vx: 0, vy: 9 });
      g.step();
    }
  };
  /** Hit the tallest pipe of a group from above. */
  const strike = (g: Game, group: number) => {
    const p = g.blocks.filter((b) => b.part === 'pipe')[[1, 8, 15][group]];
    Object.assign(g.ball, { x: p.x, y: p.y + p.h / 2 + 0.5, vx: 0.3, vy: -11, curve: 0 });
    for (let n = 0; n < 6; n++) g.step();
  };

  it('can only be cracked where it plays', () => {
    const { g, boss } = organ();
    for (const b of g.blocks) if (b.part === 'rime') b.state = 'gone';
    strike(g, 0);
    expect(boss.hold).toEqual([CRACKS, CRACKS, CRACKS]);
    idle(g, 5, () => boss.group >= 0);
    const on = boss.group;
    strike(g, (on + 1) % 3);
    expect(boss.hold).toEqual([CRACKS, CRACKS, CRACKS]);
    strike(g, on);
    expect(boss.hold[on]).toBe(CRACKS - 1);
  });

  it('drops icicles under the pipe that sounds, and grows new ice, but not forever', () => {
    const { g, boss, part } = organ();
    let x = NaN;
    idle(g, 9, () => {
      for (const h of g.happened.splice(0)) if (h.t === 'note') x = h.x;
      return part('icicle').some((b) => b.state === 'fall');
    });
    expect(part('icicle').find((b) => b.state === 'fall')!.x).toBeCloseTo(x, 1);
    let grown = 0;
    for (let k = 0; k < 14; k++) {
      for (const b of part('rime')) b.state = 'gone';
      idle(g, 12, () => boss.group >= 0);
      idle(g, 12, () => boss.group < 0);
      grown += part('rime').filter((b) => b.state === 'up').length;
    }
    expect(grown).toBe(48);
  });

  it('loses its pipes group by group, and the last one brings down everything', () => {
    const { g, boss, part } = organ();
    for (const b of part('rime')) b.state = 'gone';
    for (let k = 0; k < 400 && boss.stage < 3; k++) {
      idle(g, 12, () => boss.group >= 0);
      const on = boss.group,
        before = boss.stage;
      strike(g, on);
      if (boss.stage > before && boss.stage < 3) {
        expect(part('pipe').filter((_, i) => groupOf(i) === on).some((b) => b.state === 'up')).toBe(false);
        expect(part('chest').every((b) => b.state === 'up')).toBe(true);
      }
    }
    expect(boss.stage).toBe(3);
    expect(g.blocks.some((b) => b.state === 'up')).toBe(false);
    idle(g, 12, () => g.phase === 'won');
    expect(g.phase).toBe('won');
  });
});

describe('the Blast Furnace', () => {
  const furnace = () => {
    const g = new Game(build(NAMES.indexOf('The Blast Furnace')));
    g.launch();
    return { g, boss: g.boss as Furnace, part: (p: string) => g.blocks.filter((b) => b.part === p) };
  };
  /** Keep the ball out of the way, at the side. */
  const idle = (g: Game, s: number, until = () => false) => {
    for (let i = 0; i < s / STEP && !until(); i++) {
      Object.assign(g.ball, { x: 6.4, y: 3, vx: 0, vy: 9 });
      g.step();
    }
  };
  const knock = (g: Game, x: number, y: number, vx: number, vy: number) => {
    Object.assign(g.ball, { x, y, vx, vy, curve: 0 });
    for (let n = 0; n < 6; n++) g.step();
  };
  const cut = (g: Game, i: number) => {
    const p = g.blocks.filter((b) => b.part === 'pull')[i],
      s = i ? 1 : -1;
    for (let k = 0; k < LINKS; k++) knock(g, p.x + s * 0.6, p.y, -s * 11, 1);
  };

  it('pours where it says it will, which stuns the bat and costs no life', () => {
    const { g, boss } = furnace();
    expect(boss.burns()).toEqual([]);
    idle(g, 9, () => boss.burns().length > 0);
    const x = boss.burns()[0].x;
    expect(Math.abs(x)).toBeGreaterThan(2.5);
    g.want = g.bat.x = -x;
    idle(g, 0.2);
    expect(g.bat.stun).toBe(0);
    g.want = g.bat.x = boss.burns()[0].x;
    idle(g, 0.02);
    expect(g.bat.stun).toBeGreaterThan(0);
    expect(g.lives).toBe(3);
  });

  it('loses an arm to each hammer, then hangs by its collar, which brings down everything', () => {
    const { g, boss, part } = furnace(),
      collar = part('collar')[0],
      top = () => {
        for (let k = 0; k < COLLAR; k++) knock(g, collar.x, collar.y + 0.9, 0.5, -11);
      };
    top();
    expect(boss.hold[2]).toBe(COLLAR);
    cut(g, 1);
    expect([boss.stage, part('arm')[1].state]).toEqual([1, 'up']);
    idle(g, 2);
    expect(part('arm').map((b) => b.state === 'up')).toEqual([true, false]);
    expect(boss.lean).toBeLessThan(-0.03);
    cut(g, 0);
    idle(g, 3);
    expect(part('arm').some((b) => b.state === 'up')).toBe(false);
    expect(boss.sag).toBeGreaterThan(0.6);
    expect(boss.stage).toBe(2);
    top();
    expect(boss.stage).toBe(3);
    expect(g.blocks.some((b) => b.state === 'up')).toBe(false);
    idle(g, 12, () => g.phase === 'won');
    expect(g.phase).toBe('won');
  });
});

describe('the forge hammers', () => {
  const drop = () => {
    const g = new Game(build(NAMES.indexOf('The drop hammers')));
    g.launch();
    const hammer = g.blocks.find((b) => b.part === 'hammer')!,
      below = g.blocks.filter((b) => b.set && b.y < hammer.y && Math.abs(b.x - hammer.x) < W * 0.9),
      others = g.blocks.filter((b) => b !== hammer && !below.includes(b));
    return { g, hammer, below, others };
  };
  it('hang still, and crash through everything below once the chain goes, but nothing else', () => {
    const { g, hammer, below, others } = drop();
    const wait = (s: number) => {
      for (let i = 0; i < s / STEP; i++) {
        Object.assign(g.ball, { x: 6.4, y: 3, vx: 0, vy: 9 });
        g.step();
      }
    };
    wait(2);
    expect(hammer.state).toBe('up');
    expect(below).toHaveLength(10);
    g.chains[0].state = 'gone';
    recheck(g);
    wait(2);
    expect(below.every((b) => b.state === 'gone')).toBe(true);
    expect(others.every((b) => b.state === 'up')).toBe(true);
    expect(hammer.state).toBe('gone');
    expect(g.best).toBeGreaterThanOrEqual(11);
  });
  it('stun the bat, and cost no life', () => {
    const { g, hammer } = drop();
    g.chains[0].state = 'gone';
    recheck(g);
    g.want = hammer.x;
    let stunned = false;
    for (let i = 0; i < 2 / STEP; i++) {
      Object.assign(g.ball, { x: 6.4, y: 3, vx: 0, vy: 9 });
      g.step();
      stunned ||= g.bat.stun > 0;
    }
    expect([stunned, g.lives]).toEqual([true, 3]);
  });
});

describe('ice', () => {
  /** How far the load has slid along its platform a moment after one chain goes. */
  const slid = (kind: Block['kind']) => {
    const { blocks, chains } = build(NAMES.indexOf('The sledge run')),
      beam = chains[0].block,
      load = blocks.filter((b) => !b.set && b !== beam && b.kind === 'ice' && b.x < 0);
    for (const b of load) b.kind = kind;
    for (const b of [beam, ...load]) b.state = 'fall';
    chains[0].state = 'gone';
    const along = () => load.reduce((a, b) => a + (b.x - beam.x) * Math.cos(beam.a) + (b.y - beam.y) * Math.sin(beam.a), 0) / load.length,
      from = along();
    for (let i = 0; i < 60; i++) stepFalling([beam, ...load], [chains[1]], STEP);
    return Math.abs(along() - from);
  };
  it('slides off a tipping platform sooner than stone does', () => {
    expect(slid('ice')).toBeGreaterThan(slid('stone') * 1.3);
  });
});

describe('power-ups', () => {
  it('fall out of their block, and the bat catches them', () => {
    const g = shoot('sP..ssssssss\\n....ssssssss', 1);
    run(g, 0.9);
    expect(g.gifts).toHaveLength(1);
    g.want = g.gifts[0].x;
    for (let i = 0; i < 700 && !g.power.plough; i++) {
      Object.assign(g.ball, { x: 4, y: 4, vx: 0, vy: 9 });
      g.step();
    }
    expect(g.power.plough).toBeGreaterThan(7);
  });

  it('the wrecking ball goes straight through, except through steel', () => {
    const g = shoot('SSS\nHHH\nsss\nwww\nHHH', 1, 'plough');
    run(g, 1.2);
    expect(g.blocks.filter((b) => b.state === 'gone' && b.kind !== 'steel').length).toBeGreaterThanOrEqual(4);
    expect(g.blocks.filter((b) => b.kind === 'steel' && b.state === 'up')).toHaveLength(3);
  });

  it('fire runs through wood and stops at stone', () => {
    const g = shoot('wwwwwws', 0, 'fire');
    run(g, 5);
    expect(g.blocks.filter((b) => b.kind === 'wood' && b.state === 'up')).toEqual([]);
    expect(g.blocks.at(-1)!.state).toBe('up');
  });

  it('explosive shots take the neighbors too, three times', () => {
    const g = shoot('sssss\nsssss\nsssss', 2, 'blast');
    run(g, 0.85);
    expect(standing(g)).toBeLessThanOrEqual(8);
    expect(g.power.blast).toBeLessThan(3);
  });

  it('with three balls you only lose a life when the last one drops', () => {
    const g = shoot('s', 11, 'three');
    expect(g.balls).toHaveLength(3);
    for (const o of g.balls.slice(1)) Object.assign(o, { x: -4, y: -1, vx: 0, vy: -9 });
    g.want = 3;
    run(g, 0.2);
    expect([g.balls.length, g.lives]).toEqual([1, 3]);
  });

  it('two last balls dropping at the same moment cost one life', () => {
    const g = shoot('s', 11, 'three');
    for (const o of g.balls) Object.assign(o, { x: -4, y: -1, vx: 0, vy: -9 });
    g.want = 3;
    run(g, 0.3);
    expect([g.balls.length, g.lives, g.phase]).toEqual([1, 2, 'ready']);
  });

  it('the magnet holds the ball until you let go, and it flies where you aim', () => {
    const g = shoot('s', 11, 'magnet');
    Object.assign(g.ball, { x: 0, y: 2, vx: 0, vy: -9 });
    g.want = 0;
    run(g, 0.4);
    expect(g.isHeld).toBe(true);
    g.turnAim(-0.6);
    g.launch();
    run(g, 0.1);
    expect(Math.atan2(g.ball.vx, g.ball.vy)).toBeCloseTo(-0.6, 1);
    expect(g.power.magnet).toBe(2);
  });

  it('are all gone after losing the ball', () => {
    const g = shoot('s', 0, 'plough');
    g.give('magnet');
    Object.assign(g.ball, { x: 4, y: 0, vx: 0, vy: -9 });
    g.want = -3;
    run(g, 0.4);
    expect(Object.values(g.power).every((p) => p === 0)).toBe(true);
  });
});

describe('ball', () => {
  it('keeps inside the field at full speed and never ends up inside a block', () => {
    const g = new Game(build(TRIAL));
    g.batHits = 100;
    g.launch();
    for (let i = 0; i < 120 * 90 && g.phase === 'play'; i++) {
      g.want = g.ball.x + Math.sin(i / 97) * 0.7;
      g.ball.heat = 1;
      g.step();
      expect(Math.abs(g.ball.x)).toBeLessThanOrEqual(HALF);
      expect(g.ball.y).toBeLessThan(15.7);
      for (const b of g.blocks)
        if (b.state === 'up' && Math.abs(g.ball.x - b.x) <= b.w / 2 - 0.03 && Math.abs(g.ball.y - b.y) <= b.h / 2 - 0.03)
          expect.fail(`the ball is inside block ${b.id}`);
    }
  });

  it('goes where the bat sends it', () => {
    for (const [off, way] of [[-0.8, -1], [0.8, 1]] as const) {
      const g = new Game(build(TRIAL));
      g.launch();
      Object.assign(g.ball, { x: off * 0.95, y: 1.6, vx: 0, vy: -9 });
      while (g.ball.vy < 0) g.step();
      expect(Math.sign(g.ball.vx)).toBe(way);
    }
  });
});

describe('a whole game', () => {
  it('often gets the ball in behind the wall, and more often for somebody who aims', () => {
    // Without power-ups, which help everybody
    const plain = () => {
      const level = build(TRIAL);
      for (const b of level.blocks) b.gift = undefined;
      return new Game(level);
    };
    const best = (aim: 'in' | 'any') => {
      const all = Array.from({ length: 50 }, (_, i) => play(plain(), i + 1, aim).best);
      return all.reduce((a, b) => a + b, 0) / all.length;
    };
    const aimed = best('in');
    expect(aimed).toBeGreaterThanOrEqual(25);
    expect(aimed).toBeGreaterThan(best('any'));
  }, 240_000);

  it.each(NAMES.map((n, i) => [n, i] as const))('%s: can be won by somebody with human reactions', (_, index) => {
    let won = 0;
    for (let seed = 1; seed <= 12; seed++) if (play(new Game(build(index)), seed, 'in').phase === 'won') won++;
    expect(won).toBeGreaterThanOrEqual(9);
  }, 240_000);

  it('a fast ball coming back can usually be caught by an ordinary player', () => {
    // Without easing off on the way back, this player catches only about one in three
    expect(caught(0.35, 12, 1, 200)).toBeGreaterThanOrEqual(55);
  }, 60_000);
});

describe('the replay', () => {
  const finish = (wall: string) => {
    const g = new Game(build(0, wall)),
      r = new Replay();
    g.launch();
    Object.assign(g.ball, { x: columnX(1), y: 11, vx: 0, vy: 12, curve: 0 });
    for (let i = 0, over = 0; i < 60 * 40 && over < 40; i++) {
      g.step(1 / 120);
      g.step(1 / 120);
      r.record(g, g.happened.splice(0), 1 / 60);
      if (g.phase === 'won') over++;
    }
    expect(g.phase).toBe('won');
    return { g, r };
  };
  it('shows the last breaks once each, then puts everything back', () => {
    const { g, r } = finish('iiii\niiii');
    const after = JSON.stringify([g.blocks, g.balls, g.bat.x]);
    expect(r.start(g)).not.toBeNull();
    let broken = 0,
      most = 0;
    for (let i = 0; i < 2000 && r.on; i++) {
      broken += r.step(g, 1 / 60).filter((h) => h.t === 'break').length;
      most = Math.max(most, g.blocks.filter((b) => b.state === 'up').length);
    }
    expect([broken, most, g.phase]).toEqual([8, 8, 'won']);
    expect(JSON.stringify([g.blocks, g.balls, g.bat.x])).toBe(after);
  });
  it('shows a boss falling, however long its pieces take to settle', () => {
    const g = new Game(build(NAMES.indexOf('The Log Crane'))),
      boss = g.boss as Crane,
      r = new Replay();
    g.launch();
    boss.stage = 2;
    boss.phase = 'lift';
    boss.grip = 1;
    let since = 0;
    for (let i = 0; i < 60 * 20 && since < 60; i++) {
      const h = g.blocks.find((b) => b.part === 'hoist')!;
      if (i < 30) Object.assign(g.ball, { x: 0.6, y: 3, vx: 0, vy: 9 });
      else if (boss.stage === 2) Object.assign(g.ball, { x: h.x + 0.35, y: h.y, vx: -11, vy: 1 });
      else Object.assign(g.ball, { x: 0.6, y: 3, vx: 0, vy: 9 });
      g.step(1 / 60);
      r.record(g, g.happened.splice(0), 1 / 60);
      if (g.phase === 'won') since++;
    }
    expect(g.phase).toBe('won');
    expect(r.start(g)).not.toBeNull();
    const rib = r.step(g, 1.5).filter((h) => h.t === 'rib');
    expect(rib).toHaveLength(1);
    while (r.on) r.step(g, 1 / 60);
    expect(g.phase).toBe('won');
  });
  it('is left out when the end is a single block', () => {
    const { g, r } = finish('.s');
    expect(r.start(g)).toBeNull();
    expect(g.phase).toBe('won');
  });
});

describe('the music', () => {
  const after = (m: Mood, streak: number, s: number) => {
    for (let i = 0; i < s * 60; i++) m.step(streak, 1 / 60);
    return m.level;
  };
  it('fills out at once, stays up long after a streak, then steps down one level at a time', () => {
    const m = new Mood(14);
    expect(after(m, 5, 0.05)).toBe(1);
    expect(after(m, 20, 0.05)).toBe(2);
    expect(after(m, 0, 13)).toBe(2);
    expect(after(m, 0, 2)).toBe(1);
    expect(after(m, 0, 14)).toBe(0);
  });
  it('a new streak in between keeps it up', () => {
    const m = new Mood(14);
    after(m, 20, 0.1);
    after(m, 0, 10);
    after(m, 15, 0.1);
    expect(after(m, 0, 10)).toBe(2);
  });
});

describe('the endless tower', () => {
  const each = (f: (seed: number, floor: number) => void) => {
    for (let seed = 1; seed <= 25; seed++) for (let floor = 1; floor <= 40; floor++) f(seed, floor);
  };
  it('has walls that stand by themselves, hang from something solid, and never overlap', () => {
    each((seed, floor) => {
      const { blocks, chains } = floorOf(seed, floor),
        name = `tower ${seed}, wall ${floor}`;
      expect(unsupported(blocks, chains), name).toEqual([]);
      for (const c of chains) if (!c.from?.set) expect.fail(`${name}: a chain hangs from nothing`);
      if (Math.min(...blocks.map((b) => b.y)) < 6) expect.fail(`${name}: too low`);
      for (const a of blocks)
        for (const b of blocks) {
          if (a.id >= b.id || Math.abs(a.x - b.x) > 6 || Math.abs(a.y - b.y) > 1.5) continue;
          const m = meet(a, b);
          if (m && Math.max(...m.points.map((p) => p[2])) > 0.03) expect.fail(`${name}: ${a.id} and ${b.id} overlap`);
        }
    });
  }, 60_000);
  it('always has a way in from below, behind at most three soft blocks', () => {
    each((seed, floor) => {
      const rows = design(seed, floor).wall.split('\n'),
        top = rows.findIndex((r) => r.includes('.')),
        good = [...Array(COLUMNS).keys()].some((x) => {
          let dig = 0;
          for (let y = rows.length - 1; y >= 0; y--) {
            const c = rows[y][x];
            if ('HS'.includes(c) || (c !== '.' && ++dig > 3)) return false;
            // Up here there is a room, or the open space on top
            if (c === '.' && y <= Math.max(top, rows.length - 6)) return true;
          }
          return true;
        });
      if (!good) expect.fail(`tower ${seed}, wall ${floor}\n${rows.join('\n')}`);
    });
  });
  it('is the same for the same seed, and different for another', () => {
    expect(design(5, 12)).toEqual(design(5, 12));
    expect(design(5, 12).wall).not.toBe(design(6, 12).wall);
  });
  it('gives the ball back when a wall is down, lowers the next one, and adds a ball every third wall', () => {
    const g = new Game(floorOf(3, 1), (n) => floorOf(3, n));
    for (let floor = 2; floor <= 13; floor++) {
      g.launch();
      expect(g.phase).toBe('play');
      for (const b of g.blocks) b.state = 'gone';
      g.step();
      expect([g.floor, g.phase, g.balls.length, g.streak]).toEqual([floor, 'ready', 1, 0]);
      expect(g.left).toBeGreaterThan(40);
      g.launch();
      expect(g.phase).toBe('ready');
      run(g, LOWER + 0.1);
      expect(g.lives).toBe(Math.min(MOST, 3 + Math.floor((floor - 1) / 3)));
    }
  });
});
