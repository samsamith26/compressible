import { formatValue } from '@/lib/format'
import { plain } from '@/features/inlet/shared/labels'
import type { ReflectStop } from './model'

const AMBER = 'border-l-2 border-down bg-down/8 px-4 py-3 text-sm leading-relaxed'

/**
 * Why the shock train ended, when that needs saying outside the drawing. Failures read as amber
 * information, ordinary ends as a quiet line. A Mach reflection gets no notice here: the drawing
 * marks it and its shock detail explains it (`MachReflectionNote`).
 */
export function ReflectStopNotice({ stop, thetaDeg, m1, shockCount }: { readonly stop: ReflectStop; readonly thetaDeg: number; readonly m1: number; readonly shockCount: number }) {
  switch (stop.kind) {
    case 'machReflection':
      // Marked on the drawing and its caption, and explained in that shock's detail.
      return null
    case 'leadingEdge':
      return (
        <div role="status" className={AMBER}>
          <p className="font-medium text-down">Bow shock at the leading edge</p>
          <p className="text-ink">
            The ramp turns the flow θ = <span className="num">{plain(thetaDeg)}°</span>, more than θmax ={' '}
            <span className="num">{formatValue(stop.thetaMaxDeg, 3)}°</span> at M₁ = <span className="num">{plain(m1)}</span>,
            so no attached shock forms and nothing reflects.
          </p>
        </div>
      )
    case 'subsonic':
      return (
        <div role="status" className={AMBER}>
          <p className="font-medium text-down">The flow is subsonic before reflection {shockCount + 1}</p>
          <p className="text-ink">
            Shock {shockCount} leaves M = <span className="num">{formatValue(stop.upstreamMach, 4)}</span>, so no further
            oblique shock can form.
          </p>
        </div>
      )
    case 'channelEnd':
      return (
        <p role="status" className="px-1 text-sm text-muted">
          Shock {shockCount} reaches the end of the channel before the opposite wall.
        </p>
      )
    case 'shockLimit':
      return (
        <p role="status" className="px-1 text-sm text-muted">
          Stopped after {stop.limit} reflections, the most this view draws; more would form before the walls meet.
        </p>
      )
    case 'wallsMeet':
      return (
        <p role="status" className="px-1 text-sm text-muted">
          The walls close in: after shock {shockCount} the channel is narrower than 1% of H.
        </p>
      )
  }
}

/** The failed reflection, explained compactly inside its own shock detail. */
export function MachReflectionNote({ upstreamMach, thetaDeg, thetaMaxDeg }: { readonly upstreamMach: number; readonly thetaDeg: number; readonly thetaMaxDeg: number }) {
  return (
    <div className={AMBER}>
      <p className="text-ink">
        <span className="font-medium text-down">Regular reflection is impossible here.</span> At incoming M ={' '}
        <span className="num">{formatValue(upstreamMach, 4)}</span> the wall needs θ = <span className="num">{plain(thetaDeg)}°</span> of
        turning, but an attached shock can turn at most θmax = <span className="num">{formatValue(thetaMaxDeg, 3)}°</span>, so a Mach
        reflection forms instead (not modeled).
      </p>
      <p className="mt-1 text-ink">To keep regular reflections, shorten the duct, lower θ, or raise the cowl.</p>
    </div>
  )
}
