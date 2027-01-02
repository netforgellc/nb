import { GUN_ROUNDS, type Sim } from './sim';
import { flat, turn, type Spot } from './util';
import type { View } from './view';

const green = '#9bffab',
  amber = '#ffc261',
  glass = '#061913dc',
  cyan = '#8fe3dc';
const deg = 180 / Math.PI;
const digits = (a: number) => String(((Math.round(a) % 360) + 360) % 360).padStart(3, '0');
const range = (d: number) => (d < 1000 ? `${Math.round(d)} M` : `${(d / 1000).toFixed(2)} KM`);

function label(p: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color = green, width = 360) {
  p.font = `bold ${size}px B612, monospace`;
  p.fillStyle = color;
  p.fillText(text, x, y, width);
}

// North is -Z. Yaw increases to the left, compass headings to the right.
function tape(p: CanvasRenderingContext2D, s: Sim, yaw: number, target?: Spot) {
  const head = (Math.PI - yaw) * deg;
  p.fillStyle = glass;
  p.fillRect(-228, 3, 456, 66);
  p.fillStyle = green;
  for (let i = Math.ceil((head - 52) / 5) * 5; i < head + 52; i += 5) {
    const x = (i - head) * 4;
    const major = i % 15 === 0;
    p.fillRect(x - 0.7, 40, 1.4, major ? -8 : -4);
    if (major && Math.abs(x) > 44) label(p, digits(i), x, 25, 13);
  }
  label(p, `${digits(head)}°`, 0, 25, 18);
  p.fillRect(-1, 34, 2, 8);
  const mark = (to: Spot, home: boolean) => {
    const m = s.me;
    const x = flat(m, to) < 0.5 ? 0 : turn(Math.atan2(to.x - m.x, to.z - m.z), yaw) * deg * 4;
    if (home) {
      const d = flat(m, to);
      const at = Math.max(-200, Math.min(200, x));
      const words = d < 3 ? 'HOME' : `HOME  ${range(d)}`;
      label(p, x < -208 ? `‹ ${words}` : x > 208 ? `${words} ›` : words,
        Math.max(-163, Math.min(163, at)), 60, 13, cyan);
      if (Math.abs(x) <= 208) {
        p.fillStyle = cyan;
        p.fillRect(at - 1, 38, 2, 13);
      }
    } else if (Math.abs(x) > 208) {
      label(p, x < 0 ? '< JOB' : 'JOB >', Math.sign(x) * 199, 47, 14, amber);
    } else {
      p.fillStyle = amber;
      p.beginPath();
      p.moveTo(x, 41);
      p.lineTo(x - 7, 53);
      p.lineTo(x + 7, 53);
      p.fill();
    }
  };
  mark(s.home, true);
  if (target) mark(target, false);
}

function objective(s: Sim) {
  const jobs = s.jobs,
    j = jobs?.current;
  const aboard = s.crew.filter((a) => a.state === 'aboard').length;
  if (s.last?.stage === 4) return { to: s.home, name: 'Fly home', cue: 'Return to the pad' };
  if (jobs && j) {
    // aim() normally handles delivery. A full cabin must return even if
    // the job still points at somebody waiting for a second trip.
    const full = j.people.length > 0 && aboard >= s.gear.seats;
    const to = full ? s.home : jobs.aim(j);
    const count = jobs.count(j);
    const progress = count && j.kind !== 'final' ? `  ${count[0]}/${count[1]}` : '';
    let cue = full ? `Full  /  Fly ${aboard} home` : jobs.note(j);
    if (j.kind === 'final' && s.ship) {
      const ship = s.ship,
        left = `${ship.targets.length} left`;
      if (ship.stage < 2) cue = `Strip guns, launcher & radar  /  ${left}`;
      else if (ship.stage === 2) {
        const t = ship.eta;
        const clock = Number.isFinite(t) ? `  /  ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} to sea` : '';
        cue = `Hit engine stacks  /  ${left}${clock}`;
      } else cue = `Hit open missile hatches  /  ${left}`;
    }
    return { to, name: j.name + progress, cue };
  }
  if (aboard || s.cargo.some((c) => c.state === 'slung' && c.kind !== 'charge'))
    return { to: s.home, name: 'Fly home', cue: aboard ? `${aboard} aboard` : 'Deliver cargo' };
  if (s.zone.mission) {
    const options = [
      { to: s.foes.find((f) => f.kind === 'command' && f.alive), name: 'Destroy command' },
      { to: s.crew.find((a) => ['wait', 'run', 'lift'].includes(a.state)), name: 'Winch up crew' },
      { to: s.foes.find((f) => f.kind === 'radar' && f.alive), name: 'Destroy radar' },
    ];
    const next = options.filter((q) => q.to).sort((a, b) => flat(a.to!, s.me) - flat(b.to!, s.me))[0];
    if (next) return { ...next, cue: 'Tab  Map' };
  }
  return { to: undefined, name: '', cue: jobs ? 'J  Next job     Tab  Map' : 'Tab  Map' };
}

export class Nav {
  panel(p: CanvasRenderingContext2D, s: Sim, saved: boolean) {
    const { to, name, cue } = objective(s),
      m = s.me,
      g = s.gear;
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    const row = (words: string, i: number, color = green) => label(p, words.toUpperCase(), 320, 33 + i * 61, 43, color, 610);
    if (m.state === 'parked') {
      const aboard = s.crew.filter((a) => a.state === 'aboard').length;
      const servicing =
        m.hp < 100 || m.fuel < g.fuel || m.gun < GUN_ROUNDS || m.rockets < g.rockets || m.missiles < g.missiles || m.air < g.air || m.flares < g.flares;
      const fuel = m.fuel === Infinity ? 100 : Math.floor((100 * m.fuel) / g.fuel);
      row(`${servicing ? 'SERVICING' : aboard ? 'UNLOADING' : 'READY'}${saved ? '   /   SAVED' : ''}`, 0, amber);
      row(`HULL ${Math.floor(m.hp)}%   FUEL ${fuel}%   GUN ${Math.floor(m.gun)}   ABOARD ${aboard}`, 1);
    } else {
      row(to ? `${name}  ${range(flat(m, to))}` : 'NAV    /    NO JOB', 0, amber);
      row(cue, 1);
    }
  }
  draw(p: CanvasRenderingContext2D, s: Sim, v: View, u: number): void {
    p.save();
    p.translate(p.canvas.width / 2, 0);
    p.scale(u, u);
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    const { to, cue } = objective(s);
    if (v.seat.zoom) {
      const timer = cue.match(/\d+:\d\d/);
      if (timer) label(p, `TIME  ${timer[0]}`, 0, 44, 18, amber);
    } else tape(p, s, v.seat.yaw, to);
    const m = s.me,
      d = flat(m, s.home),
      speed = Math.hypot(m.vx, m.vz);
    const mid = p.canvas.height / (2 * u);
    if (m.state === 'flying' && d < 52 && (speed < 3 || (s.home.x - m.x) * m.vx + (s.home.z - m.z) * m.vz > 0) && !v.seat.glance && !v.seat.zoom) {
      const sn = Math.sin(m.yaw),
        cs = Math.cos(m.yaw),
        dx = s.home.x - m.x,
        dz = s.home.z - m.z;
      const y = mid + 8,
        x = 334,
        k = 40 / Math.max(15, d);
      p.fillStyle = glass;
      p.fillRect(x - 65, y - 56, 130, 134);
      p.strokeStyle = green;
      p.lineWidth = 1.5;
      p.beginPath();
      p.arc(x, y, 10, 0, Math.PI * 2);
      p.stroke();
      p.fillStyle = amber;
      p.fillRect(x + (-cs * dx + sn * dz) * k - 4, y - (sn * dx + cs * dz) * k - 4, 8, 8);
      p.beginPath();
      p.moveTo(x, y);
      p.lineTo(x + (-cs * m.vx + sn * m.vz) * Math.min(k, 40 / speed), y - (sn * m.vx + cs * m.vz) * Math.min(k, 40 / speed));
      p.stroke();
      label(p, `PAD ${Math.round(d)} M    DRIFT ${Math.round(speed)}`, x, y + 51, 12);
      label(p, speed >= 7 ? 'SLOW DOWN' : d < 10 ? 'RELEASE KEYS' : 'CENTER PAD', x, y + 68, 12, amber);
    }
    p.restore();
  }
}