import type { ReflectStop } from './model'

/**
 * The flow-field caption's line on why the chain ended, for the stops that need only a line (the
 * bow shock and subsonic flow get an amber notice instead; null for those). It lives under the
 * drawing, so its appearing or changing as a drag crosses a stop never moves the drawing.
 */
export function stopCaption(stop: ReflectStop, shockCount: number): string | null {
  switch (stop.kind) {
    case 'machReflection':
      // Shock 1 is the leading-edge shock, so shock k + 1 is reflection k.
      return `Chain ends at reflection ${shockCount} (shock ${shockCount + 1}): Mach reflection (not modeled).`
    case 'channelEnd':
      return `Shock ${shockCount} reaches the end of the channel before the opposite wall.`
    case 'shockLimit':
      return `Stopped after ${stop.limit} shocks, the most this view draws; more would form before the walls meet.`
    case 'wallsMeet':
      return `The walls close in: after shock ${shockCount} the channel is narrower than 1% of H.`
    case 'leadingEdge':
    case 'subsonic':
      return null
  }
}
