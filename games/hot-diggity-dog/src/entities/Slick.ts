/**
 * A patch of mustard left by the Mustard Trail power-up.
 *
 * Dogs crossing one are briefly slowed. The owner is immune, so the power-up is a tool for
 * shaping a chase rather than a way to trap yourself (SPEC §4.2).
 */
export interface Slick {
  x: number;
  y: number;
  until: number;
  ownerId: number;
}
