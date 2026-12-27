// Prints how scripted players do. Run with: npm run balance
import { CLUMSY, IDLE, SHARP, play, type Skill } from './bot';

const seeds = 40;
const rows: Skill[] = [IDLE, CLUMSY, SHARP, { ...SHARP, name: 'sharp, lines of 3', line: 3 }, { ...SHARP, name: 'sharp, lines of 20', line: 20 }, { ...SHARP, name: 'sharp, never throws', throws: false }];
for (const skill of rows) {
  const runs = Array.from({ length: seeds }, (_, i) => play(i + 1, skill));
  const mean = (f: (r: (typeof runs)[0]) => number) => runs.reduce((a, r) => a + f(r), 0) / seeds;
  const times = runs.map((r) => r.sim.time).sort((a, b) => a - b);
  console.log(
    skill.name.padEnd(20),
    `time ${mean((r) => r.sim.time).toFixed(0)}s (${times[Math.floor(seeds * 0.1)].toFixed(0)}-${times[Math.floor(seeds * 0.9)].toFixed(0)})`.padEnd(22),
    `score ${mean((r) => r.sim.score).toFixed(0)}`.padEnd(14),
    `clock ${runs.filter((r) => r.sim.over === 'clock').length} skull ${runs.filter((r) => r.sim.over === 'skull').length} unfinished ${runs.filter((r) => !r.sim.over).length}`.padEnd(36),
    `deliveries ${mean((r) => r.sim.deliveries).toFixed(1)} fruit ${mean((r) => r.sim.delivered).toFixed(0)} cuts ${mean((r) => r.cuts).toFixed(1)} hits ${mean((r) => r.hits).toFixed(1)} lost ${mean((r) => r.lost).toFixed(0)} thrown ${mean((r) => r.thrown).toFixed(0)} smashed ${mean((r) => r.sim.smashed).toFixed(0)} stuck ${mean((r) => r.still).toFixed(1)} visitors ${mean((r) => r.visitors).toFixed(1)}`,
  );
}
