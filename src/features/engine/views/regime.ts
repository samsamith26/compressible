import { formatValue } from '@/lib/format'
import type { ChokedNozzle } from '@/physics'

export const REGIME_NAME: Readonly<Record<ChokedNozzle['regime'], string>> = {
  underexpanded: 'Under-expanded',
  ideal: 'Ideally expanded',
  overexpanded: 'Over-expanded',
  shockInNozzle: 'Normal shock inside the nozzle',
}

/** One sentence on how the exit pressure compares with ambient, and what that does to the flow. */
export function regimeSentence(n: ChokedNozzle, pa: number): string {
  const ratio = pa > 0 ? n.exit.pressure / pa : Infinity
  switch (n.regime) {
    case 'underexpanded':
      return pa === 0 ? 'Exhausting to vacuum: the plume keeps expanding after the exit.' : `pe is ${formatValue(ratio, 3)} × pa: the plume keeps expanding after the exit.`
    case 'ideal':
      return 'pe matches pa to within 3 %: the most thrust this nozzle can give here.'
    case 'overexpanded':
      return `pe is ${formatValue(ratio, 3)} × pa: oblique shocks pinch the plume at the exit.`
    case 'shockInNozzle':
      return `Ambient pressure pushes a normal shock into the nozzle at A/A* = ${formatValue(n.shock?.areaRatio ?? null, 4)}; the flow leaves subsonic at pe = pa. A real nozzle would separate from the wall before the shock got this far in.`
  }
}
