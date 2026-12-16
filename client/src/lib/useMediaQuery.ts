import { useCallback, useSyncExternalStore } from 'react'

/**
 * Vero quando la media query è soddisfatta, e si aggiorna se la finestra
 * cambia. Letto con useSyncExternalStore: nessun effetto, nessun lampo.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [query])

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}
