/** Which plume schematic to draw for a nozzle state. */

import type { ChokedNozzle } from '@/physics'

export type PlumeKind = 'vacuum' | 'underexpanded' | 'ideal' | 'overexpanded' | 'separated' | 'internalShock'

export function plumeKind(n: ChokedNozzle, pa: number): PlumeKind {
  if (n.regime === 'shockInNozzle') return 'internalShock'
  if (n.separation) return 'separated'
  if (n.regime === 'underexpanded' && pa === 0) return 'vacuum'
  return n.regime
}
