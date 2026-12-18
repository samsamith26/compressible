import { formatValue } from '@/lib/format'
import { plain } from '@/features/inlet/shared/labels'
import type { ReflectStop } from './model'

const AMBER = 'border-l-2 border-down bg-down/8 px-4 py-3 text-sm leading-relaxed'

/**
 * The amber notice for a chain that can't start or continue at all: a bow shock at the leading
 * edge, or subsonic flow. Every other stop is a caption line under the drawing (`stopCaption`).
 */
export function ReflectStopNotice({ stop, thetaDeg, m1, shockCount }: { readonly stop: ReflectStop; readonly thetaDeg: number; readonly m1: number; readonly shockCount: number }) {
  switch (stop.kind) {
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
    case 'machReflection':
    case 'channelEnd':
    case 'shockLimit':
    case 'wallsMeet':
      // A caption line under the drawing says these (stopCaption); the failed reflection is also
      // explained in its own shock detail (MachReflectionNote).
      return null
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
