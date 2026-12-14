const numberFormat = new Intl.NumberFormat('en-GB');

export function fmt(n: number): string {
  return numberFormat.format(n);
}

/** A change in gold: +1,200, −1,200 (a true minus sign) or 0. */
export function delta(n: number): string {
  return n > 0 ? `+${fmt(n)}` : n < 0 ? `\u2212${fmt(-n)}` : '0';
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

export { harmText } from '../engine/views';
