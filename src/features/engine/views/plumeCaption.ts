/** One-line descriptions of the plume drawing for each regime. */

import { SUMMERFIELD } from '@/physics'
import type { PlumeKind } from './plume'

export const STANDING_WAVES = 'Shock diamonds are standing waves: the gas flows through them while they stay put.'

export function plumeCaption(kind: PlumeKind, machDisk: boolean): string {
  switch (kind) {
    case 'vacuum':
      return 'Vacuum: expansion fans at the lip turn the flow outward, and the jet keeps spreading.'
    case 'underexpanded':
      return machDisk
        ? 'Strongly under-expanded: the jet balloons past the lip, ringed by a barrel shock that ends in a Mach disk.'
        : 'Under-expanded: expansion fans at the lip let the jet bulge, and the reflected waves form shock cells.'
    case 'ideal':
      return 'Ideally expanded: the jet leaves parallel at ambient pressure, with no shock cells.'
    case 'overexpanded':
      return machDisk
        ? 'Strongly over-expanded: the lip shocks meet in a Mach disk, then the jet pinches into shock diamonds.'
        : 'Over-expanded: oblique shocks at the lip pinch the jet into a chain of shock diamonds.'
    case 'separated':
      return `Separated (approximate): the flow leaves the wall where its pressure falls to ${SUMMERFIELD} pa, and the jet starts there, narrower than the exit.`
    case 'internalShock':
      return 'Normal shock inside the nozzle: the flow separates at the shock and leaves subsonic, with no shock cells.'
  }
}
