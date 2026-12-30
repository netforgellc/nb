import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/input/InputManager';

/** Just enough DOM for InputManager: Node already ships EventTarget and Event. */
class FakeElement extends EventTarget {
  isContentEditable = false;
}

function fire(target: EventTarget, type: string, props: Record<string, unknown> = {}): Event {
  const event = Object.assign(new Event(type, { cancelable: true }), props);
  target.dispatchEvent(event);
  return event;
}

const mouse = (x: number, y: number, buttons = 0) => ({
  pointerType: 'mouse',
  pointerId: 1,
  clientX: x,
  clientY: y,
  buttons,
});
const finger = (id: number, x: number, y: number) => ({
  pointerType: 'touch',
  pointerId: id,
  clientX: x,
  clientY: y,
});

let win: EventTarget;
let canvas: FakeElement;
let input: InputManager;

beforeEach(() => {
  win = new EventTarget();
  vi.stubGlobal('window', win);
  for (const name of [
    'HTMLElement',
    'HTMLInputElement',
    'HTMLTextAreaElement',
    'HTMLSelectElement',
  ]) {
    vi.stubGlobal(name, class extends FakeElement {});
  }
  canvas = new FakeElement();
  input = new InputManager();
  input.attach(canvas as unknown as HTMLElement);
  input.setActive(true);
});

afterEach(() => vi.unstubAllGlobals());

describe('mouse', () => {
  it('stops boosting when the button is released over a menu instead of the canvas', () => {
    fire(canvas, 'pointerdown', mouse(100, 0, 1));
    expect(input.sample(0, 0).boostHeld).toBe(true);
    fire(win, 'pointerup', mouse(100, 0));
    expect(input.sample(0, 0).boostHeld).toBe(false);
  });

  it('steers by the locked pointer, whose events keep reporting the same place', () => {
    const pointer = { x: 0, y: 80 };
    input.pointer = pointer;
    fire(win, 'pointermove', mouse(100, 0));
    expect(input.sample(0, 0).targetHeading).toBeCloseTo(Math.PI / 2, 9);
    pointer.y = -80;
    fire(canvas, 'pointerdown', mouse(100, 0, 1));
    expect(input.sample(0, 0)).toMatchObject({ boostHeld: true });
    expect(input.sample(0, 0).targetHeading).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('stops boosting when a menu opens, and does not resume by itself', () => {
    fire(canvas, 'pointerdown', mouse(100, 0, 1));
    input.setActive(false);
    input.setActive(true);
    expect(input.sample(0, 0).boostHeld).toBe(false);
  });

  it('notices a button released outside the browser window', () => {
    fire(canvas, 'pointerdown', mouse(100, 0, 1));
    fire(win, 'pointermove', mouse(110, 0, 0));
    expect(input.sample(0, 0).boostHeld).toBe(false);
  });

  it('tracks aim while an overlay covers the canvas', () => {
    fire(win, 'pointermove', mouse(0, -80));
    expect(input.sample(0, 0).targetHeading).toBeCloseTo(-Math.PI / 2, 9);
  });
});

describe('keyboard', () => {
  it('claims Space during play but leaves it to menu buttons', () => {
    expect(fire(win, 'keydown', { code: 'Space' }).defaultPrevented).toBe(true);
    expect(input.sample(0, 0).boostHeld).toBe(true);

    input.setActive(false);
    expect(fire(win, 'keydown', { code: 'Space' }).defaultPrevented).toBe(false);
  });

  it('does not let a boost held through death press the focused menu button', () => {
    fire(win, 'keydown', { code: 'Space' });
    input.setActive(false);
    expect(fire(win, 'keydown', { code: 'Space', repeat: true }).defaultPrevented).toBe(true);
  });
});

describe('touch', () => {
  it('never boosts from steering alone, however far the drag', () => {
    fire(canvas, 'pointerdown', finger(1, 0, 0));
    fire(win, 'pointermove', finger(1, 300, 0));
    expect(input.sample(0, 0)).toMatchObject({ targetHeading: 0, boostHeld: false });
  });

  it('keeps boosting on the second finger when the steering finger lifts', () => {
    fire(canvas, 'pointerdown', finger(1, 0, 0));
    fire(canvas, 'pointerdown', finger(2, 200, 0));
    fire(win, 'pointerup', finger(1, 0, 0));
    expect(input.sample(0, 0).boostHeld).toBe(true);
    fire(win, 'pointerup', finger(2, 200, 0));
    expect(input.sample(0, 0).boostHeld).toBe(false);
  });
});
