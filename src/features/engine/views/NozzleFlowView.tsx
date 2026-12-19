import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useAnimationFrames } from '@/hooks/useAnimationFrames'
import { useDocumentTheme } from '@/hooks/useDocumentTheme'
import { useElementWidth } from '@/hooks/useElementWidth'
import { usePointerDrag } from '@/hooks/usePointerDrag'
import { cn } from '@/lib/cn'
import { formatValue } from '@/lib/format'
import { mix, SHADE_STOPS } from '@/lib/sequential'
import type { ChokedNozzle, FlowPoint } from '@/physics'
import type { NozzleShade } from '../useEngine'
import type { FlowAt } from './flowModel'
import { fitFrame, jetEdges, motionModel, noiseTile, particles, px, textureOffset, TEXTURE_TILE, type Frame, type Motion } from './flowMotion'
import { jetModel, jetOrigin, type Jet, type JetPoint } from './jet'
import { areaRatioFromRadius, nozzleContour } from './nozzleGeometry'
import { plumeCaption, STANDING_WAVES } from './plumeCaption'
import type { PlumeKind } from './plume'

interface NozzleFlowViewProps {
  readonly eps: number
  readonly alphaDeg: number
  readonly flow: FlowAt
  /** The solved nozzle, or null when the throat does not choke (no plume). */
  readonly choked: ChokedNozzle | null
  readonly kind: PlumeKind | null
  readonly paPc: number
  /** Chamber pressure, Pa. */
  readonly pcPa: number
  readonly gamma: number
  /** Stagnation speed of sound √(γ R Tc), m/s. */
  readonly a0: number
  readonly shade: NozzleShade
  readonly onEps: (eps: number) => void
  readonly stale: boolean
}

const SIDES: readonly (1 | -1)[] = [1, -1]
/** Shocks inside the jet use the shock token: amber, lifted in light mode for the dark end of the blue ramp. */
const SHOCK_STROKE = 'stroke-shock'
const SHADE_LABEL: Readonly<Record<NozzleShade, string>> = { M: 'Mach number', p: 'p/pc', T: 'T/Tc' }
const INK: Readonly<Record<'light' | 'dark', string>> = { light: '#17191d', dark: '#e7e5df' }

function shadeOf(f: FlowPoint, shade: NozzleShade): number {
  return shade === 'M' ? f.mach : shade === 'p' ? Math.log(f.pPc) : f.tTc
}

const pts = (ps: readonly JetPoint[], X: (x: number) => number, Y: (r: number) => number, sign: 1 | -1) =>
  ps.map((p, k) => `${k === 0 ? 'M' : 'L'}${X(p.x).toFixed(1)},${Y(sign * p.r).toFixed(1)}`).join('')

/**
 * The nozzle (to scale, in throat radii) and its plume (schematic) as one drawing, shaded by the
 * selected property from the chamber to the end of the jet. Particles move at a speed proportional
 * to the local velocity; the jet boundary ripples like a mixing layer; the shock pattern stands
 * still. The exit lip is a handle: drag it, or focus it and use the arrow keys, to change ε.
 */
export function NozzleFlowView(props: NozzleFlowViewProps) {
  const { eps, alphaDeg, flow, choked, kind, paPc, pcPa, gamma, a0, shade, onEps, stale } = props
  const [ref, measured] = useElementWidth<HTMLDivElement>()
  // Before layout (or in a test DOM) the width can read 0; never lay out narrower than a phone.
  const width = Math.max(240, measured)
  const theme = useDocumentTheme()
  const drag = usePointerDrag()
  const [frozen, setFrozen] = useState<Frame | null>(null)
  const ids = { clip: useId(), fade: useId(), tex: useId(), shade: useId() }
  const contour = nozzleContour(eps, alphaDeg)
  const live = fitFrame(contour, width)
  const f = drag.dragging && frozen !== null ? frozen : live
  const { X, Y } = px(f)

  const origin = choked === null || kind === null ? null : jetOrigin(contour, choked, kind, paPc, pcPa, gamma)
  const jet: Jet | null =
    origin === null || kind === null
      ? null
      : jetModel({ kind, origin, pPc: origin.pPc, p0Pc: origin.p0Pc, paPc, gamma, length: Math.max(1, (width + 2 - X(origin.x)) / f.scale) })
  const motion: Motion = motionModel({ contour, frame: f, width, nozzle: flow, jet, a0, jetVelocity: choked?.exit.velocity ?? 0, particles: width < 600 ? 28 : 52 })

  // Moving parts are written straight to the DOM each frame; React renders them at t = 0.
  const svgRef = useRef<SVGSVGElement>(null)
  const upperRef = useRef<SVGPathElement>(null)
  const lowerRef = useRef<SVGPathElement>(null)
  const clipRef = useRef<SVGPathElement>(null)
  const texRef = useRef<SVGPatternElement>(null)
  const dotsRef = useRef<SVGGElement>(null)
  const animating = useAnimationFrames(svgRef, (t) => {
    const e = jetEdges(motion, t)
    upperRef.current?.setAttribute('d', e.upper)
    lowerRef.current?.setAttribute('d', e.lower)
    clipRef.current?.setAttribute('d', e.outline)
    texRef.current?.setAttribute('patternTransform', `translate(${textureOffset(motion, t).toFixed(1)},0)`)
    const lines = dotsRef.current?.children
    if (lines === undefined) return
    particles(motion, t).forEach((p, k) => {
      const line = lines.item(k)
      if (line === null) return
      line.setAttribute('x1', p.x1.toFixed(1))
      line.setAttribute('y1', p.y1.toFixed(1))
      line.setAttribute('x2', p.x2.toFixed(1))
      line.setAttribute('y2', p.y2.toFixed(1))
      line.setAttribute('stroke-opacity', (0.6 * p.opacity).toFixed(2))
    })
  })

  const values = motion.stations.flatMap((s) => (s.flow === null ? [] : [shadeOf(s.flow, shade)]))
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const [c0, c1] = SHADE_STOPS[theme]
  const color = (v: number) => mix(c0, c1, hi - lo > 1e-12 ? (v - lo) / (hi - lo) : 0.5)
  const edges0 = jetEdges(motion, 0)
  const dots0 = particles(motion, 0)
  const texture = useMemo(() => noiseTile(INK[theme]), [theme])

  // Quasi-1D shading: one colour per x, so a single horizontal gradient carries it seamlessly.
  const shaded = motion.stations.filter((st) => st.flow !== null)
  const gx0 = X(shaded[0]?.x ?? 0)
  const gx1 = Math.max(gx0 + 1, X(shaded.at(-1)?.x ?? 1))
  const stops = shaded.flatMap((st) => (st.flow === null ? [] : [{ offset: (X(st.x) - gx0) / (gx1 - gx0), fill: color(shadeOf(st.flow, shade)) }]))
  const insideTo = jet === null ? Infinity : jet.origin.x
  const inside = [...contour.points.filter((p) => p.x < insideTo), ...(origin === null || jet === null ? [] : [{ x: origin.x, r: origin.r }])]
  const interior = `${inside.map((p, k) => `${k === 0 ? 'M' : 'L'}${X(p.x).toFixed(1)},${Y(p.r).toFixed(1)}`).join('')}${[...inside]
    .reverse()
    .map((p) => `L${X(p.x).toFixed(1)},${Y(-p.r).toFixed(1)}`)
    .join('')}Z`

  const wall = (sign: 1 | -1) => contour.points.map((p, k) => `${k === 0 ? 'M' : 'L'}${X(p.x).toFixed(1)},${Y(sign * p.r).toFixed(1)}`).join('')
  const lip = { x: X(contour.exit.x), y: Y(contour.exit.r) }
  const shockOpacity = (k: number) => Math.max(0.35, (0.8 + 0.2 * (jet?.strength ?? 0)) * (jet?.cells[k]?.strength ?? 0) ** 0.5)
  const fadeStart = jet === null ? width : Math.max(X(jet.origin.x) + 40, width - 0.35 * (width - X(jet.origin.x)))
  const caption = kind === null ? null : plumeCaption(kind, jet !== null && jet.machDisk !== null)

  const onKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    const factor = e.shiftKey ? 1.25 : 1.05
    const next = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? eps * factor : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? eps / factor : null
    if (next === null) return
    e.preventDefault()
    onEps(Math.min(1000, Math.max(1, next)))
  }
  const bound = drag.bind(
    (pt) => onEps(areaRatioFromRadius((f.cy - pt.y) / f.scale)),
    () => setFrozen(live),
  )
  // Only the lip starts a drag; elsewhere the drawing lets the page scroll.
  const handlers = {
    ...bound,
    onPointerDown: (ev: PointerEvent<SVGSVGElement>) => {
      if (ev.target instanceof Element && ev.target.closest('[data-lip]') !== null) bound.onPointerDown(ev)
    },
  }

  // Reflection points on screen, with the ripple's reach there as a tolerance (for checks in verify:ui).
  const reflections = jet?.reflections.filter((p) => p.x <= jet.end).map((p) => `${X(p.x).toFixed(1)},${Y(p.r).toFixed(1)},${(motion.rippleAmp * ((p.x - jet.origin.x) / (jet.end - jet.origin.x)) ** 1.5 + 0.5).toFixed(1)}`)

  return (
    <div ref={ref} className="grid min-w-0 gap-2">
      <svg
        ref={svgRef}
        width={width}
        height={f.height}
        viewBox={`0 0 ${width} ${f.height}`}
        role="group"
        aria-label={`Nozzle and plume, ε ${formatValue(eps, 4)}, shaded by ${SHADE_LABEL[shade]}. ${caption ?? 'The throat is not choked: no plume.'}`}
        data-kind={kind ?? 'unchoked'}
        data-animating={String(animating)}
        data-jet-origin={jet === null ? undefined : `${X(jet.origin.x).toFixed(1)},${Y(jet.origin.r).toFixed(1)}`}
        data-reflections={reflections?.join(';')}
        className={cn('block select-none transition-opacity', stale && 'opacity-45')}
        {...handlers}
      >
        <defs>
          <linearGradient id={ids.shade} gradientUnits="userSpaceOnUse" x1={gx0} x2={gx1} y1={0} y2={0}>
            {stops.map((st, k) => (
              <stop key={k} offset={st.offset} stopColor={st.fill} />
            ))}
          </linearGradient>
          <clipPath id={ids.clip}>
            <path ref={clipRef} d={edges0.outline} />
          </clipPath>
          <linearGradient id={`${ids.fade}-g`} gradientUnits="userSpaceOnUse" x1={fadeStart} x2={width} y1={0} y2={0}>
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id={ids.fade} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={f.height}>
            <rect x={0} y={0} width={width} height={f.height} fill={`url(#${ids.fade}-g)`} />
          </mask>
          <pattern ref={texRef} id={ids.tex} patternUnits="userSpaceOnUse" width={TEXTURE_TILE} height={TEXTURE_TILE}>
            <image href={texture} width={TEXTURE_TILE} height={TEXTURE_TILE} />
          </pattern>
        </defs>

        {/* Flow inside the nozzle, up to where the jet leaves the wall. */}
        <path d={interior} fill={`url(#${ids.shade})`} stroke={`url(#${ids.shade})`} strokeWidth={1.2} />

        {/* The tail fade applies only to a plume; without one it would hide the particles. */}
        <g mask={jet === null ? undefined : `url(#${ids.fade})`}>
          {/* The jet: fill and texture clipped to the rippling boundary. */}
          <g clipPath={`url(#${ids.clip})`}>
            {jet === null ? null : (
              <>
                <rect x={X(jet.origin.x) - 0.5} y={0} width={width - X(jet.origin.x) + 0.5} height={f.height} fill={`url(#${ids.shade})`} />
                <rect x={X(jet.origin.x)} y={0} width={width - X(jet.origin.x)} height={f.height} fill={`url(#${ids.tex})`} opacity={theme === 'dark' ? 0.16 : 0.12} />
              </>
            )}
          </g>
          {jet === null ? null : (
            <g data-jet="">
              {jet.fans.map((fan) =>
                SIDES.map((sign) => (
                  <g key={`${fan.origin.x}${sign}`} className="stroke-ink" strokeWidth={0.8} strokeOpacity={0.28 * fan.strength + 0.08}>
                    {fan.rays.map((r) => (
                      <line key={r.x + r.r} x1={X(fan.origin.x)} y1={Y(sign * fan.origin.r)} x2={X(r.x)} y2={Y(sign * r.r)} />
                    ))}
                  </g>
                )),
              )}
              {/* A thin surface-coloured halo keeps the shocks readable on the dark end of the ramp. */}
              {jet.cells.map((c, k) =>
                SIDES.map((sign) => (
                  <path key={`h${k}${sign}`} d={pts(c.points, X, Y, sign)} fill="none" className="stroke-panel" strokeWidth={3.5} strokeOpacity={0.22 * shockOpacity(k)} strokeLinejoin="round" />
                )),
              )}
              {jet.cells.map((c, k) =>
                SIDES.map((sign) => (
                  <path
                    key={`${k}${sign}`}
                    data-cell={k}
                    data-side={sign}
                    d={pts(c.points, X, Y, sign)}
                    fill="none"
                    className={SHOCK_STROKE}
                    strokeWidth={1.75}
                    strokeOpacity={shockOpacity(k)}
                    strokeLinejoin="round"
                  />
                )),
              )}
              {jet.machDisk === null ? null : (
                <g data-mach-disk="">
                  <line x1={X(jet.machDisk.x)} x2={X(jet.machDisk.x)} y1={Y(jet.machDisk.r)} y2={Y(-jet.machDisk.r)} className="stroke-panel" strokeOpacity={0.4} strokeWidth={5} strokeLinecap="round" />
                  <line x1={X(jet.machDisk.x)} x2={X(jet.machDisk.x)} y1={Y(jet.machDisk.r)} y2={Y(-jet.machDisk.r)} className={SHOCK_STROKE} strokeWidth={2.75} strokeLinecap="round" />
                </g>
              )}
              <path ref={upperRef} data-boundary="upper" d={edges0.upper} fill="none" className="stroke-ink" strokeOpacity={0.55} strokeWidth={1.25} />
              <path ref={lowerRef} data-boundary="lower" d={edges0.lower} fill="none" className="stroke-ink" strokeOpacity={0.55} strokeWidth={1.25} />
            </g>
          )}
          <g ref={dotsRef} className="stroke-panel" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true" data-particles="">
            {dots0.map((p, k) => (
              <line key={k} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} strokeOpacity={0.6 * p.opacity} />
            ))}
          </g>
        </g>

        <line x1={X(contour.points[0]?.x ?? 0)} x2={width} y1={f.cy} y2={f.cy} className="stroke-ink/25" strokeDasharray="4 4" />
        <path d={wall(1)} fill="none" className="stroke-ink" strokeWidth={3} strokeLinejoin="round" />
        <path d={wall(-1)} fill="none" className="stroke-ink" strokeWidth={3} strokeLinejoin="round" />
        <text x={X(0)} y={Y(-1) + 16} textAnchor="middle" className="fill-muted text-[11px]">
          throat
        </text>
        {origin?.at === 'shock' ? (
          <g>
            <line x1={X(origin.x)} x2={X(origin.x)} y1={Y(origin.r)} y2={Y(-origin.r)} className="stroke-down" strokeWidth={2.5} />
            <text x={X(origin.x)} y={Y(-origin.r) + 16} textAnchor="middle" className="fill-down text-[11px] font-medium">
              normal shock
            </text>
          </g>
        ) : null}
        {origin?.at === 'separation' ? (
          <g>
            <circle cx={X(origin.x)} cy={Y(origin.r)} r={3.5} className="fill-down" />
            <circle cx={X(origin.x)} cy={Y(-origin.r)} r={3.5} className="fill-down" />
            <text x={X(origin.x)} y={Y(-origin.r) + 16} textAnchor="middle" className="fill-down text-[11px] font-medium">
              separation
            </text>
          </g>
        ) : null}

        <g
          role="slider"
          data-lip=""
          style={{ touchAction: 'none' }}
          tabIndex={0}
          aria-label="Nozzle exit lip (expansion ratio)"
          aria-valuemin={1}
          aria-valuemax={1000}
          aria-valuenow={Number(eps.toPrecision(4))}
          aria-valuetext={`ε ${formatValue(eps, 4)}`}
          onKeyDown={onKeyDown}
          className="cursor-ns-resize outline-none [&:focus-visible>circle:last-child]:stroke-ring"
        >
          <circle cx={lip.x} cy={lip.y} r={16} fill="transparent" />
          <circle cx={lip.x} cy={lip.y} r={6.5} className="fill-panel stroke-up" strokeWidth={2.5} />
        </g>
        <text x={lip.x - 12} y={Math.max(12, lip.y - 9)} textAnchor="end" className="num fill-ink text-[12px]">
          ε {formatValue(eps, 4)}
        </text>
        {choked === null ? null : (
          <text x={lip.x - 12} y={Math.min(f.height - 4, Y(-contour.exit.r) + 18)} textAnchor="end" className="num fill-muted text-[11px]">
            Me {formatValue(choked.exit.mach, 3)}
          </text>
        )}
      </svg>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted">
        {values.length === 0 ? null : (
          <>
            <span>Shaded by {SHADE_LABEL[shade]}</span>
            <span className="num">{formatValue(shade === 'p' ? Math.exp(lo) : lo, 3)}</span>
            <span aria-hidden="true" className="h-2.5 w-28 rounded-sm" style={{ background: `linear-gradient(to right, ${c0}, ${c1})` }} />
            <span className="num">{formatValue(shade === 'p' ? Math.exp(hi) : hi, 3)}</span>
            {shade === 'p' ? <span>(log scale)</span> : null}
          </>
        )}
        {contour.notToScale ? <span>Half-angle drawn at 6°: length not to scale.</span> : null}
        {jet === null ? null : <span>Plume: schematic, not to scale.</span>}
      </div>
      {caption === null ? (
        <p className="px-1 text-sm">The throat is not choked: subsonic flow throughout, and no supersonic plume.</p>
      ) : (
        <p className="px-1 text-sm">{caption}</p>
      )}
      <p className="px-1 text-xs text-muted">
        {jet !== null && jet.cells.length > 0 ? `${STANDING_WAVES} ` : ''}Drag the exit lip, or focus it and use ↑/↓ (Shift for bigger steps).
      </p>
    </div>
  )
}
