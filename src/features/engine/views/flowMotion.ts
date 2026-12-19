/**
 * Pixel geometry of the combined nozzle-and-plume drawing, and the parts of it that move: the
 * rippling jet boundary, the particles and the drifting turbulence texture. All functions of time
 * are pure, so a static frame (reduced motion) is simply t = 0.
 */

import { R_UNIVERSAL } from '@/physics'
import { flowStations, radiusAt, transit, xAtTau, type Station, type Transit } from './flowPath'
import type { FlowAt } from './flowModel'
import type { Jet } from './jet'
import type { Contour } from './nozzleGeometry'
import { ripple } from './ripple'

export interface Frame {
  /** World x at the left padding. */
  readonly x0: number
  /** Pixels per throat radius. */
  readonly scale: number
  readonly cy: number
  readonly pad: number
  readonly height: number
}

const PAD = 14

/** Fit the nozzle into the left part of the drawing (at most ~half), leaving the rest to the plume. */
export function fitFrame(c: Contour, width: number): Frame {
  const x0 = c.points[0]?.x ?? 0
  const span = c.exit.x - x0
  const rMax = Math.max(2, c.exit.r) * 1.4
  const target = Math.min(320, Math.max(170, width * 0.4))
  const scale = Math.min((target - 2 * PAD) / (2 * rMax), (0.52 * (width - 2 * PAD)) / span)
  const cy = PAD + rMax * scale
  return { x0, scale, cy, pad: PAD, height: Math.round(2 * cy) }
}

export const px = (f: Frame) => ({
  X: (x: number) => f.pad + (x - f.x0) * f.scale,
  Y: (r: number) => f.cy - r * f.scale,
  /** World x at pixel column `p`. */
  worldX: (p: number) => f.x0 + (p - f.pad) / f.scale,
})

/** On-screen speed of the fastest real flows: this fraction of the drawing's width per second at 3000 m/s. */
const SPEED_FRACTION = 0.3
const SPEED_REF = 3000
/** The mixing layer (ripples, texture) convects at about half the jet velocity. */
const CONVECTION = 0.5
/** Particle streak length, in seconds of travel. */
const STREAK_S = 0.045
const SAMPLES = 72
export const TEXTURE_TILE = 240

interface Lane {
  readonly eta: number
  readonly offset: number
  /** Shown in the chamber; the others fade in through the converging section, so the slow chamber is not crowded. */
  readonly chamber: boolean
}

export interface Motion {
  readonly frame: Frame
  readonly stations: readonly Station[]
  readonly transit: Transit
  readonly jet: Jet | null
  readonly lanes: readonly Lane[]
  /** Transit-time units per second. */
  readonly rate: number
  readonly rippleAmp: number
  /** Plume lengths per second. */
  readonly ripplePhaseRate: number
  /** Pixels per second. */
  readonly textureSpeed: number
  /** World x where the converging section starts (particle fade-in). */
  readonly fadeFrom: number
}

export interface MotionInput {
  readonly contour: Contour
  readonly frame: Frame
  readonly width: number
  readonly nozzle: FlowAt
  readonly jet: Jet | null
  /** Stagnation speed of sound √(γ R Tc), m/s: converts the stations' speeds to m/s. */
  readonly a0: number
  /** Exit (jet) velocity, m/s. */
  readonly jetVelocity: number
  readonly particles: number
}

const fract = (v: number) => v - Math.floor(v)

/** Stagnation speed of sound √(γ R Tc_eff), m/s, with c* efficiency η applied as Tc_eff = η² Tc. */
export function stagnationSoundSpeed(gamma: number, molarMass: number, tc: number, eta: number): number {
  return Math.sqrt(((gamma * R_UNIVERSAL) / molarMass) * tc * eta * eta)
}

export function motionModel(m: MotionInput): Motion {
  const stations = flowStations(m.contour, m.nozzle, m.jet)
  const tr = transit(stations)
  const k = (SPEED_FRACTION * m.width) / SPEED_REF
  const lanes = Array.from({ length: m.particles }, (_, i) => ({
    eta: fract(i * 0.618034 + 0.31) * 1.7 - 0.85,
    offset: fract(i * 0.7548777) * tr.total,
    chamber: i % 4 === 0,
  }))
  const plumePx = m.jet === null ? 1 : Math.max(1, (m.jet.end - m.jet.origin.x) * m.frame.scale)
  const coneStart = m.contour.points[1]?.x ?? 0
  return {
    frame: m.frame,
    stations,
    transit: tr,
    jet: m.jet,
    lanes,
    rate: (m.a0 * k) / m.frame.scale,
    rippleAmp: m.jet === null ? 0 : Math.min(7, Math.max(2, 0.08 * m.jet.origin.r * m.frame.scale)),
    ripplePhaseRate: (CONVECTION * m.jetVelocity * k) / plumePx,
    textureSpeed: CONVECTION * m.jetVelocity * k,
    fadeFrom: coneStart,
  }
}

export interface Edges {
  readonly upper: string
  readonly lower: string
  /** Closed outline of the jet (both edges), for clipping the plume's fill and texture. */
  readonly outline: string
}

/** The rippled jet edges at time t. Empty without a jet. */
export function jetEdges(m: Motion, t: number): Edges {
  const jet = m.jet
  if (jet === null) return { upper: '', lower: '', outline: '' }
  const { X } = px(m.frame)
  const { cy, scale } = m.frame
  const phase = t * m.ripplePhaseRate
  const len = jet.end - jet.origin.x
  const up: string[] = []
  const lo: string[] = []
  for (let k = 0; k <= SAMPLES; k++) {
    const xi = k / SAMPLES
    const x = jet.origin.x + xi * len
    const r = jet.boundary(x) * scale
    const xs = X(x).toFixed(1)
    up.push(`${xs},${(cy - r - m.rippleAmp * ripple(xi, phase, 0)).toFixed(1)}`)
    lo.push(`${xs},${(cy + r + m.rippleAmp * ripple(xi, phase, 2.4)).toFixed(1)}`)
  }
  const upper = `M${up.join('L')}`
  const lower = `M${lo.join('L')}`
  return { upper, lower, outline: `${upper}L${[...lo].reverse().join('L')}Z` }
}

export interface Particle {
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
  readonly opacity: number
}

/** Particle streaks at time t: each a short segment back along its path, longer where it is faster. */
export function particles(m: Motion, t: number): Particle[] {
  const { X } = px(m.frame)
  const { cy, scale } = m.frame
  const back = STREAK_S * m.rate
  return m.lanes.map((lane) => {
    const tau = lane.offset + t * m.rate
    const x = xAtTau(m.transit, tau)
    const behind = xAtTau(m.transit, tau - back)
    const xb = behind > x ? x : behind
    const y = (wx: number) => cy - lane.eta * radiusAt(m.stations, wx) * scale
    const fade = lane.chamber || x >= 0 ? 1 : Math.min(1, Math.max(0, (x - m.fadeFrom) / (0 - m.fadeFrom)))
    return { x1: X(xb), y1: y(xb), x2: X(x), y2: y(x), opacity: fade * fade * (3 - 2 * fade) }
  })
}

/** Horizontal offset of the turbulence texture at time t, px (wrapped to one tile). */
export function textureOffset(m: Motion, t: number): number {
  return (t * m.textureSpeed) % TEXTURE_TILE
}

/** A tileable turbulence texture in `color`, as an SVG data URL (rendered once by the browser). */
export function noiseTile(color: string): string {
  const n = Number.parseInt(color.replace('#', ''), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(3))
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${TEXTURE_TILE}' height='${TEXTURE_TILE}'>` +
    `<filter id='n' x='0' y='0' width='100%' height='100%'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='0.014 0.05' numOctaves='3' seed='7' stitchTiles='stitch'/>` +
    `<feColorMatrix values='0 0 0 0 ${c[0]} 0 0 0 0 ${c[1]} 0 0 0 0 ${c[2]} 2.4 0 0 0 -1'/>` +
    `</filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
