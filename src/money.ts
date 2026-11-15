import { KhqrInputError } from './errors.js';

/** ISO 4217 numbers KHQR takes: riel and US dollars only. */
export const KHQR_CURRENCY: Readonly<Record<string, string>> = { KHR: '116', USD: '840' };

/** The other way: the number on a KHQR to its money's code. */
export const KHQR_CURRENCY_CODE: Readonly<Record<string, string>> = { '116': 'KHR', '840': 'USD' };

/** Minor units in one major unit, for the money KHQR takes: riel has none, dollars have cents. */
const DECIMALS: Readonly<Record<string, number>> = { KHR: 0, USD: 2 };

/** How many decimals a KHQR money is written with: riel 0, dollars 2. */
export function khqrDecimals(currency: string): number {
  const decimals = DECIMALS[currency];
  if (decimals === undefined) throw new KhqrInputError('currency', `KHQR takes riel and US dollars, not ${currency}`);
  return decimals;
}

/** KHQR takes this money (riel or US dollars). */
export const khqrTakes = (currency: string): boolean => Object.prototype.hasOwnProperty.call(KHQR_CURRENCY, currency);

/** The amount as KHQR writes it: riel whole; dollars plain when whole, else with two decimals. */
export function khqrAmount(minor: number, currency: string): string {
  if (!Number.isInteger(minor) || minor <= 0) throw new KhqrInputError('amount', 'A KHQR amount is a positive whole number of minor units');
  const decimals = khqrDecimals(currency);
  const unit = 10 ** decimals;
  return minor % unit === 0 ? String(minor / unit) : (minor / unit).toFixed(decimals);
}

/**
 * A KHQR amount read back into minor units, without floating point: "4.5" dollars is 450 cents,
 * "20900" riel is 20900. Null when it is not a plain decimal above zero (up to 13 whole digits) with
 * no more places than the money has, or the money is not riel or dollars.
 */
export function khqrMinor(amount: string, currency: string): number | null {
  const decimals = DECIMALS[currency];
  if (decimals === undefined) return null;
  const match = /^(\d{1,13})(?:\.(\d+))?$/.exec(amount);
  if (!match) return null;
  const whole = match[1]!;
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  if (fraction.length > decimals) return null;
  const minor = Number(whole) * 10 ** decimals + Number(fraction.padEnd(decimals, '0') || '0');
  return minor > 0 && Number.isSafeInteger(minor) ? minor : null;
}
