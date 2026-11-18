// منصة مقاولون — synthetic national ids for the نفاذ tests: nine digits and the Luhn check digit a national id (1…)
// or an iqama (2…) carries. None is a person's: they are counted up from 100000000.
export function withCheck(nine: string): string {
  let sum = 0;
  for (let i = 0; i < 9; i++) { let d = Number(nine[i]); if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; } sum += d; }
  return nine + String((10 - (sum % 10)) % 10);
}
/** The first synthetic id from `from` on whose check digit is `last`. */
export function idEnding(last: string, from = 100000000): string {
  for (let n = from; ; n++) { const id = withCheck(String(n)); if (id.endsWith(last)) return id; }
}
