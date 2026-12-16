import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/**
 * Cartellini di stato, a spigoli quasi vivi come un'etichetta. Verde, rosso e
 * arancio significano solo buono, cattivo e da tenere d'occhio; `offer` (il
 * giallo) è riservato ai risparmi; `neutral` alle etichette senza giudizio.
 */
export type BadgeTone = 'good' | 'bad' | 'watch' | 'neutral' | 'accent' | 'offer'

const TONES: Record<BadgeTone, string> = {
  good: 'bg-good-bg text-good',
  bad: 'bg-bad-bg text-bad',
  watch: 'bg-watch-bg text-watch',
  neutral: 'bg-soft text-muted-foreground border border-border',
  // Il cartellino giallo: solo per ciò che fa risparmiare.
  offer: 'bg-offer text-on-offer font-semibold',
  accent: 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-primary dark:text-accent',
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-[4px] px-2 py-0.5 text-label font-medium',
        TONES[tone],
        className,
      )}
      {...props}
    />
  )
}
