/**
 * U.S. Standard Atmosphere, 1976 (NOAA/NASA/USAF), from sea level to 86 km geometric
 * altitude: seven layers with linear temperature in geopotential altitude.
 */

import { requireInRange } from './gas'
import { ok, type Result } from './result'

export interface AtmosphereState {
  readonly altitudeKm: number
  readonly pressurePa: number
  readonly temperatureK: number
  readonly densityKgM3: number
}

export const ATMOSPHERE_MAX_KM = 86

/** Effective Earth radius for geopotential altitude (km). */
const EARTH_RADIUS_KM = 6356.766
const G0 = 9.80665
/** Gas constant for air: the 1976 standard's universal constant 8314.32 over M0 = 28.9644. */
const R_AIR = 8314.32 / 28.9644
const GMR = (G0 * 1000) / R_AIR // g0/R per km, K/km

interface Layer {
  readonly baseKm: number
  readonly baseT: number
  readonly baseP: number
  /** Temperature gradient, K per geopotential km. */
  readonly lapse: number
}

/** Base geopotential altitudes (km) and lapse rates (K/km). */
const LAYER_DEFS: readonly (readonly [number, number])[] = [
  [0, -6.5],
  [11, 0],
  [20, 1],
  [32, 2.8],
  [47, 0],
  [51, -2.8],
  [71, -2],
]

function pressureAt(layer: Layer, h: number): number {
  const dh = h - layer.baseKm
  if (layer.lapse === 0) return layer.baseP * Math.exp((-GMR * dh) / layer.baseT)
  const t = layer.baseT + layer.lapse * dh
  return layer.baseP * (layer.baseT / t) ** (GMR / layer.lapse)
}

const SEA_LEVEL: Layer = { baseKm: 0, baseT: 288.15, baseP: 101325, lapse: -6.5 }

/** Layers above sea level, each starting where the one below ends. */
function buildLayers(): readonly Layer[] {
  const layers: Layer[] = [SEA_LEVEL]
  let below = SEA_LEVEL
  for (const [baseKm, lapse] of LAYER_DEFS.slice(1)) {
    below = {
      baseKm,
      baseT: below.baseT + below.lapse * (baseKm - below.baseKm),
      baseP: pressureAt(below, baseKm),
      lapse,
    }
    layers.push(below)
  }
  return layers
}

const LAYERS = buildLayers()

function layerAt(h: number): Layer {
  let found = SEA_LEVEL
  for (const l of LAYERS) if (h >= l.baseKm) found = l
  return found
}

const ALTITUDE_RANGE = { lo: 0, hi: ATMOSPHERE_MAX_KM, loInclusive: true, hiInclusive: true }

export function standardAtmosphere(altitudeKm: number): Result<AtmosphereState> {
  const z = requireInRange('altitude', altitudeKm, ALTITUDE_RANGE)
  if (!z.ok) return z
  const h = (EARTH_RADIUS_KM * altitudeKm) / (EARTH_RADIUS_KM + altitudeKm)
  const layer = layerAt(h)
  const temperatureK = layer.baseT + layer.lapse * (h - layer.baseKm)
  const pressurePa = pressureAt(layer, h)
  return ok({ altitudeKm, pressurePa, temperatureK, densityKgM3: pressurePa / (R_AIR * temperatureK) })
}
