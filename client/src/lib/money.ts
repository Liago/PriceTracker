/**
 * La differenza fra due prezzi, scritta come i prezzi: punto decimale, niente
 * separatori, al massimo due decimali e senza zeri finali (299 - 279.9 → "19.1").
 * L'arrotondamento al centesimo toglie il rumore dei float (19.099999…).
 */
export function moneyDiff(a: number, b: number): string {
  return String(Math.round(Math.abs(a - b) * 100) / 100)
}
