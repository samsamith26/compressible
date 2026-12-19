/**
 * The one-hue sequential ramp shared by the shaded flow drawings (inlet regions, nozzle). Validated
 * with the dataviz palette script (monotone lightness, single hue, light end ≥ 2:1 against the panel)
 * in both themes. In light mode higher values are darker; in dark mode they are lighter.
 */

import type { Theme } from './theme'

export const SHADE_STOPS: Readonly<Record<Theme, readonly [string, string]>> = {
  light: ['#8fb0e0', '#1b4383'],
  dark: ['#2b5089', '#98b9f1'],
}

function channels(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Linear mix of two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
  const ca = channels(a)
  const cb = channels(b)
  return `#${ca
    .map((c, i) => Math.round(c + ((cb[i] ?? c) - c) * t))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`
}
