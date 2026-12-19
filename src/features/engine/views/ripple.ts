/**
 * Travelling ripple on the jet boundary, like the eddies of a turbulent mixing layer: zero at the
 * point where the jet leaves the wall, growing downstream. Three wavelengths moving at slightly
 * different speeds keep it from looking mechanical.
 *
 * `xi` is the distance along the plume (0 at the origin, 1 at the end); `phase` advances by one
 * plume length per unit at the convection speed; `seed` decorrelates the two edges. The result is in
 * units of the local amplitude envelope, so |ripple| ≤ xi^1.5.
 */

interface Wave {
  /** Waves per plume length. */
  readonly k: number
  /** Relative convection speed. */
  readonly c: number
  readonly a: number
  /** Phase offset per unit seed. */
  readonly s: number
}

const WAVES: readonly Wave[] = [
  { k: 3.1, c: 1, a: 0.58, s: 1 },
  { k: 5.3, c: 1.12, a: 0.27, s: 2.1 },
  { k: 9.7, c: 0.93, a: 0.15, s: 0.7 },
]

export function ripple(xi: number, phase: number, seed: number): number {
  if (xi <= 0) return 0
  let sum = 0
  for (const w of WAVES) sum += w.a * Math.sin(2 * Math.PI * w.k * (xi - w.c * phase) + w.s * seed)
  return xi ** 1.5 * sum
}
