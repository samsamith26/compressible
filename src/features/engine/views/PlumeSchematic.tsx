import { useId } from 'react'
import { useElementWidth } from '@/hooks/useElementWidth'
import { cn } from '@/lib/cn'
import type { PlumeKind } from './plume'

interface PlumeSchematicProps {
  readonly kind: PlumeKind
  /** 0…1, how far off design (see plumeStrength). */
  readonly strength: number
  readonly stale: boolean
}

const HEIGHT = 200
const EXIT_X = 64
const HALF = 34

const CAPTION: Readonly<Record<PlumeKind, string>> = {
  vacuum: 'Vacuum: the jet keeps expanding and spreads wide past the lip.',
  underexpanded: 'Under-expanded: expansion fans at the lip flare the plume outward.',
  ideal: 'Ideally expanded: a straight, parallel jet.',
  overexpanded: 'Over-expanded: oblique shocks at the lip pinch the jet into a chain of shock diamonds.',
  separated: 'Separated (approximate): the flow leaves the wall inside the nozzle, and the jet is narrower than the exit.',
  internalShock: 'Normal shock inside the nozzle: the jet leaves subsonic, short and diffuse.',
}

/** Upper boundary of the jet; the lower one mirrors it about the centreline. */
function boundary(kind: PlumeKind, s: number, w: number, cy: number): string {
  const top = cy - HALF
  const len = w - EXIT_X
  switch (kind) {
    case 'vacuum':
      return `M${EXIT_X},${top} C${EXIT_X + 30},${top - 40} ${EXIT_X + len * 0.35},${cy - HALF * 2.7} ${w},${cy - HALF * 2.85}`
    case 'underexpanded': {
      const bulge = HALF * (1 + 0.9 * s)
      return `M${EXIT_X},${top} C${EXIT_X + len * 0.15},${cy - bulge} ${EXIT_X + len * 0.3},${cy - bulge} ${EXIT_X + len * 0.45},${cy - HALF * (1 + 0.45 * s)} S${EXIT_X + len * 0.75},${cy - bulge * 0.95} ${w},${cy - HALF * (1 + 0.55 * s)}`
    }
    case 'ideal':
      return `M${EXIT_X},${top} L${w},${cy - HALF * 1.05}`
    case 'overexpanded': {
      const neck = HALF * (1 - 0.35 * s)
      return `M${EXIT_X},${top} C${EXIT_X + len * 0.12},${cy - neck} ${EXIT_X + len * 0.2},${cy - neck} ${EXIT_X + len * 0.3},${cy - HALF * 0.92} S${EXIT_X + len * 0.5},${cy - neck * 1.02} ${EXIT_X + len * 0.62},${cy - HALF * 0.9} S${EXIT_X + len * 0.85},${cy - neck * 1.05} ${w},${cy - HALF * 0.88}`
    }
    case 'separated':
      return `M${EXIT_X - 16},${cy - HALF * 0.8} C${EXIT_X + 10},${cy - HALF * 0.62} ${EXIT_X + len * 0.25},${cy - HALF * 0.6} ${EXIT_X + len * 0.4},${cy - HALF * 0.66} S${EXIT_X + len * 0.75},${cy - HALF * 0.58} ${w},${cy - HALF * 0.64}`
    case 'internalShock':
      return `M${EXIT_X},${top} C${EXIT_X + len * 0.2},${cy - HALF * 1.1} ${EXIT_X + len * 0.35},${cy - HALF * 1.35} ${EXIT_X + len * 0.55},${cy - HALF * 1.6}`
  }
}

/** Shock diamonds: crossing oblique shocks, each cell shorter and fainter downstream. */
function diamonds(kind: PlumeKind, s: number, w: number, cy: number): string[] {
  if (kind !== 'overexpanded' && kind !== 'separated') return []
  const half = kind === 'separated' ? HALF * 0.62 : HALF * (1 - 0.2 * s)
  const start = kind === 'separated' ? EXIT_X + 8 : EXIT_X
  const cell = (w - start) / 3.4
  return [0, 1, 2].map((k) => {
    const x0 = start + k * cell
    const h = half * (1 - 0.12 * k)
    return `M${x0},${cy - h} L${x0 + cell * 0.5},${cy} L${x0 + cell},${cy - h} M${x0},${cy + h} L${x0 + cell * 0.5},${cy} L${x0 + cell},${cy + h}`
  })
}

/** Plume shape for the current regime. A labelled schematic: nothing here is computed. */
export function PlumeSchematic({ kind, strength, stale }: PlumeSchematicProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const gradId = useId()
  const clipId = useId()
  const cy = HEIGHT / 2
  const upper = boundary(kind, strength, width, cy)
  const mirror = `translate(0,${2 * cy}) scale(1,-1)`
  const fans = kind === 'underexpanded' || kind === 'vacuum' ? [0.2, 0.45, 0.7] : []
  return (
    <div ref={ref} className="grid gap-2">
      <svg width={width} height={HEIGHT} role="img" aria-label={`Plume schematic: ${CAPTION[kind]}`} className={cn('block transition-opacity', stale && 'opacity-45')}>
        <defs>
          <linearGradient id={gradId} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="var(--up)" stopOpacity={kind === 'internalShock' ? 0.3 : 0.38} />
            <stop offset="1" stopColor="var(--up)" stopOpacity="0" />
          </linearGradient>
          <clipPath id={clipId}>
            <rect x={EXIT_X - 20} y={0} width={width} height={HEIGHT} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <path d={`${upper} L${width},${cy} L${EXIT_X - 20},${cy} Z`} fill={`url(#${gradId})`} />
          <path d={`${upper} L${width},${cy} L${EXIT_X - 20},${cy} Z`} fill={`url(#${gradId})`} transform={mirror} />
          <path d={upper} fill="none" className="stroke-up" strokeWidth={1.5} />
          <path d={upper} fill="none" className="stroke-up" strokeWidth={1.5} transform={mirror} />
          {diamonds(kind, strength, width, cy).map((d) => (
            <path key={d} d={d} fill="none" className="stroke-down" strokeWidth={1.5} />
          ))}
          {fans.map((t) => (
            <g key={t} className="stroke-muted" strokeWidth={1}>
              <line x1={EXIT_X} y1={cy - HALF} x2={EXIT_X + 70} y2={cy - HALF + 70 * Math.tan(t)} />
              <line x1={EXIT_X} y1={cy + HALF} x2={EXIT_X + 70} y2={cy + HALF - 70 * Math.tan(t)} />
            </g>
          ))}
        </g>
        {/* The end of the nozzle, for scale. */}
        <path d={`M0,${cy - HALF * 0.55} L${EXIT_X},${cy - HALF} M0,${cy + HALF * 0.55} L${EXIT_X},${cy + HALF}`} className="stroke-ink" strokeWidth={3} />
        {kind === 'internalShock' ? <line x1={EXIT_X - 22} x2={EXIT_X - 22} y1={cy - HALF * 0.9} y2={cy + HALF * 0.9} className="stroke-down" strokeWidth={2.5} /> : null}
        {kind === 'separated' ? <circle cx={EXIT_X - 16} cy={cy - HALF * 0.8} r={3.5} className="fill-down" /> : null}
        <text x={width - 6} y={HEIGHT - 8} textAnchor="end" className="fill-muted text-[11px]">
          schematic, not to scale
        </text>
      </svg>
      <p className="px-1 text-sm">{CAPTION[kind]}</p>
    </div>
  )
}
