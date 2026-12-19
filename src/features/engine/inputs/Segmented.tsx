import { useId, type KeyboardEvent } from 'react'
import { cn } from '@/lib/cn'

interface SegmentedProps<T extends string> {
  readonly label: string
  readonly options: readonly { readonly value: T; readonly name: string }[]
  readonly value: T
  readonly onChange: (value: T) => void
}

/** A small radio group drawn as a segmented control; arrow keys move the choice. */
export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  const labelId = useId()
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    e.preventDefault()
    const i = options.findIndex((o) => o.value === value)
    const next = options[(i + step + options.length) % options.length]
    if (next === undefined) return
    onChange(next.value)
    e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus()
  }
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium" id={labelId}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="grid auto-cols-fr grid-flow-col rounded-md border border-rule bg-panel p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            data-value={o.value}
            aria-checked={value === o.value}
            tabIndex={value === o.value ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={onKeyDown}
            className={cn(
              'rounded px-2 py-1.5 text-sm transition-colors',
              value === o.value ? 'bg-ink font-medium text-paper' : 'text-muted hover:bg-ink/8 hover:text-ink',
            )}
          >
            {o.name}
          </button>
        ))}
      </div>
    </div>
  )
}
