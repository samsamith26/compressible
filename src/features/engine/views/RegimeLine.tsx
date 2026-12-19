import { cn } from '@/lib/cn'
import type { ChokedNozzle } from '@/physics'
import { REGIME_NAME, regimeSentence } from './regime'

export function RegimeLine({ n, pa }: { readonly n: ChokedNozzle; readonly pa: number }) {
  return (
    <div className="grid gap-1 border-b border-rule px-4 py-3" role="status">
      <p className="text-sm">
        <span className={cn('font-semibold', n.regime === 'shockInNozzle' || n.separation ? 'text-down' : 'text-ink')}>{REGIME_NAME[n.regime]}.</span>{' '}
        {regimeSentence(n, pa)}
      </p>
      {n.separation ? (
        <p className="text-sm text-down">
          Flow separation likely: pe is below 0.4 pa (Summerfield criterion, approximate). A real nozzle would separate from the wall
          before the ideal shock position.
        </p>
      ) : null}
    </div>
  )
}
