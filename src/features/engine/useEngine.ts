import { useMemo } from 'react'
import { useLastOk } from '@/hooks/useLastOk'
import { useSearchParams } from '@/hooks/useSearchParams'
import { expectOk } from '@/lib/invariant'
import { fieldError, type FieldError } from '@/lib/fields'
import { toQueryNumber } from '@/lib/format'
import { readEnum } from '@/lib/query'
import { err, ok } from '@/physics'
import type { ExpansionMode } from './propellants'
import { peakOf } from './sweeps'
import { ENGINE_DEFAULTS, solveEngineText, type AmbientMode, type AreaMode, type EngineField, type EngineState, type EngineText } from './text'

export type NozzleShade = 'M' | 'p' | 'T'
export const NOZZLE_SHADES: readonly NozzleShade[] = ['M', 'p', 'T']

type TextKey = Exclude<keyof EngineText, 'areaMode' | 'mode' | 'ambientMode'>

/** URL keys, all under `en.`. */
const KEY: Readonly<Record<keyof EngineText | 'shade', string>> = {
  propellant: 'en.p',
  of: 'en.of',
  pc: 'en.pc',
  throttle: 'en.thr',
  areaMode: 'en.am',
  eps: 'en.eps',
  ae: 'en.ae',
  at: 'en.at',
  alpha: 'en.a',
  eta: 'en.eta',
  mode: 'en.x',
  tcOverride: 'en.tc',
  customTc: 'en.ctc',
  customGamma: 'en.cg',
  customMw: 'en.cmw',
  customRho: 'en.crho',
  ambientMode: 'en.amb',
  alt: 'en.alt',
  pa: 'en.pa',
  shade: 'en.shade',
}

const AREA_MODES: readonly AreaMode[] = ['eps', 'ae']
const AMBIENT_MODES: readonly AmbientMode[] = ['alt', 'pa']
const EXPANSION_MODES: readonly ExpansionMode[] = ['frozen', 'equilibrium']

function defaultState(): EngineState {
  const r = solveEngineText(ENGINE_DEFAULTS)
  return expectOk(r.ok ? ok(r.value) : err('OUT_OF_RANGE', r.message))
}

const DEFAULT_STATE = defaultState()

export interface Engine {
  readonly text: EngineText
  /** Last valid state; shown dimmed while `error` is set. */
  readonly state: EngineState
  readonly error: FieldError<EngineField> | null
  /** Peak-Isp O/F at the current conditions; null for the solid and Custom. */
  readonly peak: { readonly of: number; readonly isp: number } | null
  readonly shade: NozzleShade
  readonly setText: (field: TextKey, text: string) => void
  readonly setPropellant: (id: string) => void
  readonly setAreaMode: (m: AreaMode) => void
  readonly setMode: (m: ExpansionMode) => void
  readonly setAmbientMode: (m: AmbientMode) => void
  readonly setShade: (s: NozzleShade) => void
  /** ε from a drag or key on the nozzle lip, written in the person's chosen area mode. */
  readonly setAreaRatio: (eps: number) => void
  /** O/F from the slider. */
  readonly setOf: (of: number) => void
}

function readText(params: URLSearchParams): EngineText {
  const get = (k: TextKey) => params.get(KEY[k]) ?? ENGINE_DEFAULTS[k]
  return {
    propellant: get('propellant'),
    of: get('of'),
    pc: get('pc'),
    throttle: get('throttle'),
    areaMode: readEnum(params, KEY.areaMode, AREA_MODES, ENGINE_DEFAULTS.areaMode),
    eps: get('eps'),
    ae: get('ae'),
    at: get('at'),
    alpha: get('alpha'),
    eta: get('eta'),
    mode: readEnum(params, KEY.mode, EXPANSION_MODES, ENGINE_DEFAULTS.mode),
    tcOverride: get('tcOverride'),
    customTc: get('customTc'),
    customGamma: get('customGamma'),
    customMw: get('customMw'),
    customRho: get('customRho'),
    ambientMode: readEnum(params, KEY.ambientMode, AMBIENT_MODES, ENGINE_DEFAULTS.ambientMode),
    alt: get('alt'),
    pa: get('pa'),
  }
}

export function useEngine(): Engine {
  const [params, update] = useSearchParams()
  // `params` is memoized on the query string, so these recompute only when the URL changes.
  const text = useMemo(() => readText(params), [params])
  const result = useMemo(() => solveEngineText(text), [text])
  const state = useLastOk(result, DEFAULT_STATE)
  const peak = useMemo(() => peakOf(state), [state])

  return {
    text,
    state,
    error: fieldError(result),
    peak,
    shade: readEnum(params, KEY.shade, NOZZLE_SHADES, 'M'),
    setText: (field, t) => update({ [KEY[field]]: t }),
    setPropellant: (id) => update({ [KEY.propellant]: id }),
    setAreaMode: (m) => update({ [KEY.areaMode]: m }),
    setMode: (m) => update({ [KEY.mode]: m }),
    setAmbientMode: (m) => update({ [KEY.ambientMode]: m }),
    setShade: (s) => update({ [KEY.shade]: s }),
    setAreaRatio: (eps) =>
      text.areaMode === 'eps'
        ? update({ [KEY.eps]: toQueryNumber(eps, 4) })
        : update({ [KEY.ae]: toQueryNumber(eps * state.setup.throatAreaM2 * 1e4, 4) }),
    setOf: (of) => update({ [KEY.of]: toQueryNumber(of, 3) }),
  }
}
