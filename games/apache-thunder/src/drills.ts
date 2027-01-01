import type { Sim } from './sim';
import { flat, type Spot } from './util';

/** Starting positions on a fresh, private Desert Coast (seed 6) mission. */
export function drill(sim: Sim, kind: 'convoy' | 'ridge' | 'rescue'): void {
  const jobs = sim.jobs!;
  const face = (p: Spot) => {
    sim.me.yaw = Math.atan2(p.x - sim.me.x, p.z - sim.me.z);
  };

  if (kind === 'convoy') {
    // Start the actual hunt, then move its whole formation along the road
    // past the last town. Keep its spacing, drivers and destination intact.
    sim.jump({ x: -435, z: -880 });
    const hunt = jobs.jobs.find((j) => j.kind === 'hunt')!;
    jobs.track(hunt.id);
    jobs.step(0);
    for (const f of hunt.foes) {
      f.s += 1016;
      f.yaw = f.aim = f.line!.place(f.s).yaw;
      sim.seat(f);
    }
    const car = hunt.foes.find((f) => f.kind === 'staff')!;
    hunt.spot = { x: car.x, z: car.z };
    face(car);
  } else if (kind === 'ridge') {
    // The radar hill screens the aircraft from the flak gun at cruise.
    sim.jump({ x: -410, z: -400 });
    face(sim.foes.find((f) => f.kind === 'flak' && flat(f, sim.me) < 135)!);
  } else {
    sim.jump({ x: 30, z: 460 });
    jobs.track('crew');
    // The generated crew list also includes the prison mission's captives.
    // Only the crash survivors belong to this pickup and return waypoint.
    const crew = jobs.current!;
    crew.people = crew.people.filter((a) => a.state === 'wait');
    face(crew.people[0]);
  }
}
