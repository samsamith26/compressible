/** Which plume schematic to draw for a nozzle state, and how strongly off-design it is. */

import type { ChokedNozzle } from '@/physics'

export type PlumeKind = 'vacuum' | 'underexpanded' | 'ideal' | 'overexpanded' | 'separated' | 'internalShock'

export function plumeKind(n: ChokedNozzle, pa: number): PlumeKind {
  if (n.regime === 'shockInNozzle') return 'internalShock'
  if (n.separation) return 'separated'
  if (n.regime === 'underexpanded' && pa === 0) return 'vacuum'
  return n.regime
}

/** 0 at pe = pa, rising to 1 when pe and pa differ by a factor of 10 or more. */
export function plumeStrength(n: ChokedNozzle, pa: number): number {
  if (pa === 0) return 1
  return Math.min(1, Math.abs(Math.log10(n.exit.pressure / pa)))
}
