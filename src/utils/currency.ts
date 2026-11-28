/**
 * Exact integer-cent monetary utilities for CAD calculations.
 * Never uses floating-point arithmetic for order totals, shipping, or taxes.
 */

export function formatCAD(cents: number): string {
  const safeCents = Math.round(Number.isFinite(cents) ? cents : 0);
  const negative = safeCents < 0;
  const abs = Math.abs(safeCents);
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  const formattedDollars = dollars.toLocaleString('en-CA');
  const formattedCents = String(remainder).padStart(2, '0');
  return `${negative ? '-' : ''}CAD $${formattedDollars}.${formattedCents}`;
}

export function dollarsToCents(dollarsInput: string | number): number {
  const str = String(dollarsInput ?? '').trim().replace(/[^0-9.-]/g, '');
  if (!str) return 0;
  const negative = str.startsWith('-');
  const clean = negative ? str.slice(1) : str;
  const [wholePart = '0', fracPart = ''] = clean.split('.');
  const whole = parseInt(wholePart || '0', 10);
  const frac = parseInt((fracPart + '00').slice(0, 2), 10);
  if (Number.isNaN(whole) || Number.isNaN(frac)) return 0;
  const total = whole * 100 + frac;
  return negative ? -total : total;
}

export function centsToInputDollars(cents: number): string {
  const safe = Math.round(Number.isFinite(cents) ? cents : 0);
  const dollars = Math.floor(Math.abs(safe) / 100);
  const remainder = Math.abs(safe) % 100;
  return `${safe < 0 ? '-' : ''}${dollars}.${String(remainder).padStart(2, '0')}`;
}

export function computeDiscountPercent(priceCents: number, compareAtCents: number | null): number {
  if (!compareAtCents || compareAtCents <= priceCents || compareAtCents <= 0) return 0;
  return Math.round(((compareAtCents - priceCents) * 100) / compareAtCents);
}

export function computeTaxCents(taxableCents: number, rateBasisPoints: number): number {
  if (taxableCents <= 0 || rateBasisPoints <= 0) return 0;
  // Basis points: 1300 = 13.00% = 1300 / 10000
  return Math.round((taxableCents * rateBasisPoints) / 10000);
}
