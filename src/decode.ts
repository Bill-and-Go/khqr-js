import { crc16, crcOf } from './encode.js';
import { KhqrDecodeError } from './errors.js';
import { KHQR_CURRENCY_CODE, khqrDecimals, khqrMinor } from './money.js';

/**
 * A KHQR read back (#1687): every field as it was written, and the ones people ask about by name.
 * The checksum is verified before anything is read; a code that fails it is refused, as a bank app
 * would refuse it. The PHP twin's `Khqr::decode` reads every code the same way.
 */
export interface KhqrDecoded {
  /** Every top-level field, tag to value, as written (a template such as 29 or 62 still packed). */
  tags: Record<string, string>;
  /** `12` when the amount is on the code (made for one payment), `11` when the payer types it. */
  pointOfInitiation: string | null;
  /** Whose account it is: an individual's (tag 29) or a merchant's (tag 30). */
  accountType: 'individual' | 'merchant';
  /** The Bakong account the money lands in, e.g. `shop@aba`. */
  accountId: string;
  /** Every field of the account (tag 29 or 30), tag to value. */
  account: Record<string, string>;
  /** The account's bank, when the code names one (field 02 of tag 29 or 30). */
  acquiringBank: string | null;
  /** A merchant code's merchant ID (field 01 of tag 30); null on an individual's code. */
  merchantId: string | null;
  merchantCategoryCode: string | null;
  merchantName: string | null;
  merchantCity: string | null;
  countryCode: string | null;
  /** `KHR` or `USD`. */
  currency: string;
  /** Integer minor units (riel whole, dollars in cents); null on a code with no amount on it. */
  amount: number | null;
  billNumber: string | null;
  mobileNumber: string | null;
  storeLabel: string | null;
  terminalLabel: string | null;
  purpose: string | null;
  /** Tag 62's fields (bill number 01, mobile 02, store 03, terminal 07, purpose 08, …). */
  additional: Record<string, string>;
  /** Tag 64's fields (language 00, name 01, city 02). */
  alternateLanguage: Record<string, string>;
  /** Milliseconds since the epoch, from tag 99; null when the code has no lifetime. */
  createdAt: number | null;
  expiresAt: number | null;
  /** The four hex digits that close the code, upper case, already checked against its fields. */
  crc: string;
}

/** Spaces, tabs, line breaks, NUL and vertical tab: what is trimmed off a code (as PHP's `trim`). */
const EDGE = /^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g;

/**
 * Fields `tag` + two-digit length + value, one after another, into a map. Lengths count characters
 * (Unicode code points), as NBC's SDK does. Throws `KhqrDecodeError` (`format`) on an empty text, a
 * broken field, one that runs past the end, or a tag written twice.
 */
export function readKhqrFields(text: string): Record<string, string> {
  return Object.fromEntries(fieldList(text));
}

/** The fields in the order written. */
function fieldList(text: string): [string, string][] {
  const chars = Array.from(text);
  if (chars.length === 0) throw new KhqrDecodeError('format', 'A KHQR field list is empty');
  const fields: [string, string][] = [];
  const seen = new Set<string>();
  let i = 0;
  while (i < chars.length) {
    const head = chars.slice(i, i + 4).join('');
    if (!/^\d{4}$/.test(head)) throw new KhqrDecodeError('format', `A KHQR field at ${i} has no tag and length`);
    const tag = head.slice(0, 2);
    const length = Number(head.slice(2));
    if (i + 4 + length > chars.length) throw new KhqrDecodeError('format', `KHQR field ${tag} runs past the end`);
    if (seen.has(tag)) throw new KhqrDecodeError('format', `KHQR field ${tag} is written twice`);
    seen.add(tag);
    fields.push([tag, chars.slice(i + 4, i + 4 + length).join('')]);
    i += 4 + length;
  }
  return fields;
}

/** The checksum as a JavaScript encoder counts a text with non-ASCII in it: each UTF-16 unit's low byte. */
const unitCrc16 = (text: string): string => crcOf(Array.from({ length: text.length }, (_, k) => text.charCodeAt(k)));

/** Read a KHQR text back into its fields, its checksum verified. Throws `KhqrDecodeError` when it is not one. */
export function decodeKhqr(text: string): KhqrDecoded {
  const qr = text.replace(EDGE, '');
  const list = fieldList(qr);
  const tags = Object.fromEntries(list);
  const [lastTag, crcText] = list[list.length - 1]!;
  if (lastTag !== '63' || !/^[0-9A-Fa-f]{4}$/.test(crcText)) throw new KhqrDecodeError('format', 'A KHQR ends with its checksum (tag 63)');
  const crc = crcText.toUpperCase();
  const signed = qr.slice(0, -4);
  if (crc16(signed) !== crc && !(/[^\x00-\x7F]/.test(signed) && unitCrc16(signed) === crc)) {
    throw new KhqrDecodeError('crc', 'The KHQR checksum does not match its fields');
  }
  if (tags['00'] !== '01') throw new KhqrDecodeError('format', 'A KHQR starts with payload format 01');

  const accountTag = tags['29'] !== undefined ? '29' : tags['30'] !== undefined ? '30' : null;
  if (accountTag === null) throw new KhqrDecodeError('format', 'A KHQR names a Bakong account (tag 29 or 30)');
  const account = readKhqrFields(tags[accountTag]!);
  const accountId = account['00'] ?? '';
  if (!accountId) throw new KhqrDecodeError('format', 'A KHQR names a Bakong account (tag 29 or 30, field 00)');

  const currency = tags['53'] !== undefined ? KHQR_CURRENCY_CODE[tags['53']] : undefined;
  if (!currency) throw new KhqrDecodeError('field', `KHQR takes riel (116) and US dollars (840), not ${tags['53'] ?? 'no money'}`);
  let amount: number | null = null;
  if (tags['54'] !== undefined) {
    amount = khqrMinor(tags['54'], currency);
    if (amount === null) {
      throw new KhqrDecodeError('field', `The KHQR amount ${tags['54']} is not a ${currency} amount above zero (${khqrDecimals(currency)} decimals)`);
    }
  }

  const additional = tags['62'] !== undefined ? readKhqrFields(tags['62']) : {};
  const alternateLanguage = tags['64'] !== undefined ? readKhqrFields(tags['64']) : {};
  const lifetime = tags['99'] !== undefined ? readKhqrFields(tags['99']) : {};
  for (const t of ['00', '01']) {
    if (lifetime[t] !== undefined && !/^\d{1,16}$/.test(lifetime[t])) {
      throw new KhqrDecodeError('field', 'A KHQR time (tag 99) is milliseconds since the epoch');
    }
  }
  const ms = (value: string | undefined): number | null => (value === undefined ? null : Number(value));

  return {
    tags,
    pointOfInitiation: tags['01'] ?? null,
    accountType: accountTag === '29' ? 'individual' : 'merchant',
    accountId,
    account,
    acquiringBank: account['02'] ?? null,
    merchantId: accountTag === '30' ? (account['01'] ?? null) : null,
    merchantCategoryCode: tags['52'] ?? null,
    merchantName: tags['59'] ?? null,
    merchantCity: tags['60'] ?? null,
    countryCode: tags['58'] ?? null,
    currency,
    amount,
    billNumber: additional['01'] ?? null,
    mobileNumber: additional['02'] ?? null,
    storeLabel: additional['03'] ?? null,
    terminalLabel: additional['07'] ?? null,
    purpose: additional['08'] ?? null,
    additional,
    alternateLanguage,
    createdAt: ms(lifetime['00']),
    expiresAt: ms(lifetime['01']),
    crc,
  };
}
