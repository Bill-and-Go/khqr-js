import { KhqrInputError } from './errors.js';
import { utf8 } from './md5.js';
import { KHQR_CURRENCY, khqrAmount } from './money.js';

/**
 * KHQR, Cambodia's payment QR (#883): the text a bank app scans, made here rather than by a
 * provider. The layout is the one NBC's own `bakong-khqr` SDK writes (EMVCo merchant-presented QR):
 * every field is `tag` + two-digit length + value, the amount and a lifetime are on it, and a
 * CRC-16 closes it. A bank app refuses a code whose checksum, lifetime or layout is off, so the
 * tests check this against the SDK's own expected strings.
 *
 * Pure: no clock, no network. The caller gives the time and the lifetime.
 */

/** The longest values a KHQR field holds (the SDK's limits). */
export const KHQR_MAX = { account: 32, name: 25, city: 15, bill: 25, store: 25 } as const;

export interface KhqrInput {
  /** The Bakong account the money lands in, e.g. `shop@aba`. */
  accountId: string;
  /** Who the payer's app says they are paying; Latin letters only, cut to 25. */
  merchantName: string;
  /** Where; cut to 15. Phnom Penh when not given. */
  merchantCity?: string;
  /** Integer minor units: riel whole, dollars in cents. */
  amount: number;
  /** `KHR` or `USD`. */
  currency: string;
  /** Shown on the payer's receipt: the order's reference. */
  billNumber?: string;
  /** The store's name on the payer's receipt. */
  storeLabel?: string;
  /** Milliseconds since the epoch: when made, and when bank apps stop taking it. */
  createdAt: number;
  expiresAt: number;
}

/** One field: tag, length in two digits (in characters, as `readKhqrFields` counts them), value. */
export const khqrField = (tag: string, value: string): string => `${tag}${String(Array.from(value).length).padStart(2, '0')}${value}`;

/** What a KHQR field may carry: printable Latin, the rest dropped, then cut to its length. */
function latin(text: string, max: number): string {
  return text
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

/** A Bakong account ID as KHQR carries it: `name@bank`, no spaces, up to 32. */
export const isBakongAccountId = (id: string): boolean =>
  /^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+$/.test(id) && id.length <= KHQR_MAX.account;

/** The KHQR text for one payment: dynamic (the amount is on it), individual account (tag 29). */
export function encodeKhqr(input: KhqrInput): string {
  const currency = KHQR_CURRENCY[input.currency];
  if (!currency) throw new KhqrInputError('currency', `KHQR takes riel and US dollars, not ${input.currency}`);
  const accountId = input.accountId.trim();
  if (!isBakongAccountId(accountId)) throw new KhqrInputError('account', 'That is not a Bakong account ID');
  if (!(input.expiresAt > input.createdAt)) throw new KhqrInputError('lifetime', 'A KHQR must expire after it is made');
  const name = latin(input.merchantName, KHQR_MAX.name) || 'Shop';
  const city = latin(input.merchantCity ?? '', KHQR_MAX.city) || 'Phnom Penh';

  const bill = input.billNumber ? latin(input.billNumber, KHQR_MAX.bill) : '';
  const store = input.storeLabel ? latin(input.storeLabel, KHQR_MAX.store) : '';
  const additional = (bill ? khqrField('01', bill) : '') + (store ? khqrField('03', store) : '');

  const body =
    khqrField('00', '01') +
    khqrField('01', '12') +
    khqrField('29', khqrField('00', accountId)) +
    khqrField('52', '5999') +
    khqrField('53', currency) +
    khqrField('54', khqrAmount(input.amount, input.currency)) +
    khqrField('58', 'KH') +
    khqrField('59', name) +
    khqrField('60', city) +
    (additional ? khqrField('62', additional) : '') +
    khqrField('99', khqrField('00', String(Math.trunc(input.createdAt))) + khqrField('01', String(Math.trunc(input.expiresAt)))) +
    '6304';
  return body + crc16(body);
}

/**
 * CRC-16/CCITT-FALSE (poly 0x1021, start 0xFFFF) over the text's UTF-8 bytes, as four upper-case hex
 * digits. Every field `encodeKhqr` writes is printable ASCII, where a character is its byte.
 */
export function crc16(text: string): string {
  return crcOf(utf8(text));
}

/** The checksum of these bytes (or byte-sized codes). */
export function crcOf(bytes: ArrayLike<number>): string {
  let crc = 0xffff;
  for (let k = 0; k < bytes.length; k++) {
    crc ^= (bytes[k]! & 0xff) << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
