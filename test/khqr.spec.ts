import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  KhqrDecodeError,
  KhqrInputError,
  crc16,
  decodeKhqr,
  encodeKhqr,
  isBakongAccountId,
  khqrAmount,
  khqrMd5,
  khqrMinor,
  khqrTakes,
} from '../src/index';
import { crcOf } from '../src/encode';

/** Expected strings are NBC's own, from the `bakong-khqr` SDK's tests (1.0.20). */
const SDK_CODE =
  '00020101021229180014vandoeurn@devb52045999530384054031015802KH5909Vandoeurn6010Phnom Penh9934001317272493649740113172724948497463047BD0';

describe('encodeKhqr', () => {
  it('writes the code NBC SDK writes, timestamps and checksum included', () => {
    expect(
      encodeKhqr({
        accountId: 'vandoeurn@devb',
        merchantName: 'Vandoeurn',
        amount: 10100,
        currency: 'USD',
        createdAt: 1727249364974,
        expiresAt: 1727249484974,
      }),
    ).toBe(SDK_CODE);
  });

  it('carries the bill number and the store as the SDK does', () => {
    const at = { createdAt: 1, expiresAt: 2 };
    expect(
      encodeKhqr({ accountId: 'jonhsmith@nbcq', merchantName: 'Jonh Smith', merchantCity: 'PHNOM PENH', amount: 100, currency: 'USD', billNumber: 'INV-2021-07-65822', ...at }),
    ).toMatch(/^00020101021229180014jonhsmith@nbcq520459995303840540115802KH5910Jonh Smith6010PHNOM PENH62210117INV-2021-07-65822/);
    expect(
      encodeKhqr({ accountId: 'jonhsmith@nbcq', merchantName: 'Jonh Smith', amount: 50000, currency: 'KHR', storeLabel: 'BKK-1', ...at }),
    ).toMatch(/^00020101021229180014jonhsmith@nbcq5204599953031165405500005802KH5910Jonh Smith6010Phnom Penh62090305BKK-1/);
  });

  it('checks itself with CRC-16/CCITT-FALSE, over the UTF-8 bytes', () => {
    expect(crc16('123456789')).toBe('29B1');
    // Each character is its UTF-8 bytes: é is C3 A9, as PHP's crc16 counts it.
    expect(crc16('Café')).toBe(crcOf([0x43, 0x61, 0x66, 0xc3, 0xa9]));
    expect(crc16('Café')).not.toBe(crcOf([0x43, 0x61, 0x66, 0xe9]));
    expect(crc16('00020101021129180014jonhsmith@nbcq52041A2B53031165802KH5910Jonh Smith6010Phnom Penh6304')).toBe('F7FD');
  });

  it('writes riel whole and dollars plain or to the cent', () => {
    expect(khqrAmount(20900, 'KHR')).toBe('20900');
    expect(khqrAmount(500, 'USD')).toBe('5');
    expect(khqrAmount(450, 'USD')).toBe('4.50');
    expect(khqrAmount(1, 'USD')).toBe('0.01');
    expect(() => khqrAmount(0, 'USD')).toThrow(KhqrInputError);
    expect(() => khqrAmount(100, 'THB')).toThrow(KhqrInputError);
  });

  it('keeps names to what a KHQR field holds', () => {
    const qr = encodeKhqr({ accountId: 'a@b', merchantName: 'ស្រះ Lotus & Lime Café — Riverside branch', amount: 100, currency: 'USD', createdAt: 1, expiresAt: 2 });
    // Khmer and the dash dropped, the accent folded, cut to 25.
    expect(qr).toContain('5925Lotus & Lime Cafe Riversi6010');
  });

  it('refuses what a bank app would refuse, with the reason', () => {
    const ok = { accountId: 'a@b', merchantName: 'A', amount: 100, currency: 'USD', createdAt: 1, expiresAt: 2 };
    expect(() => encodeKhqr({ ...ok, currency: 'THB' })).toThrow(expect.objectContaining({ problem: 'currency' }));
    expect(() => encodeKhqr({ ...ok, accountId: 'no account' })).toThrow(expect.objectContaining({ problem: 'account' }));
    expect(() => encodeKhqr({ ...ok, expiresAt: 1 })).toThrow(expect.objectContaining({ problem: 'lifetime' }));
    // Still a RangeError, as before it was a package.
    expect(() => encodeKhqr({ ...ok, expiresAt: 1 })).toThrow(RangeError);
    expect(isBakongAccountId('lotus_lime@aclb')).toBe(true);
    expect(isBakongAccountId('lotus lime')).toBe(false);
    expect(khqrTakes('KHR')).toBe(true);
    expect(khqrTakes('THB')).toBe(false);
  });
});

describe('khqrMd5', () => {
  const node = (text: string) => createHash('md5').update(text, 'utf8').digest('hex');

  it('is the md5 Node makes, for KHQR text and for anything else', () => {
    const samples = [
      '',
      'a',
      'abc',
      'message digest',
      SDK_CODE,
      'x'.repeat(55),
      'x'.repeat(56),
      'x'.repeat(64),
      'x'.repeat(1000),
      'ស្រះ Lotus & Lime Café — 🍋',
      '\ud800 lone half',
    ];
    for (const text of samples) expect(khqrMd5(text), JSON.stringify(text)).toBe(node(text));
  });

  it('matches the RFC 1321 test suite', () => {
    expect(khqrMd5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(khqrMd5('12345678901234567890123456789012345678901234567890123456789012345678901234567890')).toBe('57edf4a22be3c955ac49da2e2107b67a');
  });
});

describe('decodeKhqr', () => {
  it('reads NBC SDK’s code back into its fields', () => {
    const d = decodeKhqr(SDK_CODE);
    expect(d).toMatchObject({
      pointOfInitiation: '12',
      accountType: 'individual',
      accountId: 'vandoeurn@devb',
      merchantCategoryCode: '5999',
      merchantName: 'Vandoeurn',
      merchantCity: 'Phnom Penh',
      countryCode: 'KH',
      currency: 'USD',
      amount: 10100,
      createdAt: 1727249364974,
      expiresAt: 1727249484974,
      crc: '7BD0',
      billNumber: null,
    });
    expect(d.tags['54']).toBe('101');
    expect(d.tags['29']).toBe('0014vandoeurn@devb');
  });

  it('reads back what encodeKhqr wrote, riel and dollars, bill and store', () => {
    const input = { accountId: 'lotus_lime@aclb', merchantName: 'Lotus & Lime', merchantCity: 'Siem Reap', currency: 'USD', amount: 450, billNumber: '20261115-0007', storeLabel: 'Riverside', createdAt: 1763190000000, expiresAt: 1763190300000 };
    expect(decodeKhqr(encodeKhqr(input))).toMatchObject({ ...input });
    expect(decodeKhqr(encodeKhqr({ ...input, currency: 'KHR', amount: 20900 }))).toMatchObject({ currency: 'KHR', amount: 20900 });
  });

  it('reads a merchant code (tag 30) with its merchant ID and bank', () => {
    const body = '000201010211' + '3034' + '0009shop@devb' + '0109MERCH0001' + '0204ABAA' + '5204599953031165802KH5904Shop6010Phnom Penh6304';
    const d = decodeKhqr(body + crc16(body));
    expect(d).toMatchObject({ accountType: 'merchant', accountId: 'shop@devb', merchantId: 'MERCH0001', acquiringBank: 'ABAA', currency: 'KHR', amount: null, pointOfInitiation: '11' });
  });

  it('refuses a code whose checksum is off', () => {
    const broken = SDK_CODE.replace('5403101', '5403102');
    expect(() => decodeKhqr(broken)).toThrow(KhqrDecodeError);
    expect(() => decodeKhqr(broken)).toThrow(expect.objectContaining({ problem: 'crc' }));
  });

  it('refuses what is not a KHQR at all', () => {
    for (const text of ['', 'hello', 'https://example.com', SDK_CODE.slice(0, -10), '0002016304ABCD']) {
      expect(() => decodeKhqr(text), text).toThrow(KhqrDecodeError);
    }
  });

  it('reads an amount into minor units without floating point', () => {
    expect(khqrMinor('4.5', 'USD')).toBe(450);
    expect(khqrMinor('4.50', 'USD')).toBe(450);
    expect(khqrMinor('0.01', 'USD')).toBe(1);
    expect(khqrMinor('20900', 'KHR')).toBe(20900);
    expect(khqrMinor('1.5', 'KHR')).toBeNull();
    expect(khqrMinor('1.001', 'USD')).toBeNull();
    expect(khqrMinor('-1', 'USD')).toBeNull();
    expect(khqrMinor('0', 'USD')).toBeNull();
    expect(khqrMinor('4.', 'USD')).toBeNull();
    expect(khqrMinor(' 4.5', 'USD')).toBeNull();
    expect(khqrMinor('4.5', 'THB')).toBeNull();
  });

  it('gives every field by the names the PHP twin uses', () => {
    const d = decodeKhqr(encodeKhqr({ accountId: 'a@b', merchantName: 'A', amount: 100, currency: 'USD', billNumber: 'B-1', storeLabel: 'S', createdAt: 1, expiresAt: 2 }));
    expect(Object.keys(d)).toEqual([
      'tags', 'pointOfInitiation', 'accountType', 'accountId', 'account', 'acquiringBank', 'merchantId', 'merchantCategoryCode',
      'merchantName', 'merchantCity', 'countryCode', 'currency', 'amount', 'billNumber', 'mobileNumber', 'storeLabel',
      'terminalLabel', 'purpose', 'additional', 'alternateLanguage', 'createdAt', 'expiresAt', 'crc',
    ]);
    expect(d).toMatchObject({ account: { '00': 'a@b' }, additional: { '01': 'B-1', '03': 'S' }, alternateLanguage: {}, merchantId: null });
  });

  it('names what is wrong: the layout, the checksum or a field', () => {
    const sign = (body: string) => body + crc16(body);
    const head = '000201010212' + '29070003a@b';
    const tail = '5802KH5901A6002PP6304';
    expect(() => decodeKhqr(sign(head + '5303764' + tail))).toThrow(expect.objectContaining({ problem: 'field' })); // THB
    expect(() => decodeKhqr(sign(head + '53038405401x' + tail))).toThrow(expect.objectContaining({ problem: 'field' }));
    expect(() => decodeKhqr(sign(head + '530384054010' + tail))).toThrow(expect.objectContaining({ problem: 'field' })); // zero
    expect(() => decodeKhqr(sign(head + '5303840' + '99060002x1' + tail))).toThrow(expect.objectContaining({ problem: 'field' }));
    expect(() => decodeKhqr(sign('000201010212' + '5303840' + tail))).toThrow(expect.objectContaining({ problem: 'format' })); // no account
    expect(() => decodeKhqr(sign(head + '5303840' + '5303840' + tail))).toThrow(expect.objectContaining({ problem: 'format' })); // twice
    expect(() => decodeKhqr(sign(head + '5303840' + '6203xyz' + tail))).toThrow(expect.objectContaining({ problem: 'format' })); // bad 62
    expect(() => decodeKhqr('0002016304ABCD')).toThrow(expect.objectContaining({ problem: 'crc' }));
    // Spaces and line breaks around a code are not part of it.
    expect(decodeKhqr(`  ${SDK_CODE}
`).accountId).toBe('vandoeurn@devb');
  });

  it('takes a Khmer name in tag 64 checked either way: UTF-8 bytes or UTF-16 units', () => {
    const body = '000201010211' + '29070003a@b' + '5303116' + '5802KH5901A6002PP' + '6411' + '0002km0101ក' + '6304';
    expect(decodeKhqr(body + crc16(body)).alternateLanguage).toEqual({ '00': 'km', '01': 'ក' });
    let unit = 0xffff;
    for (let k = 0; k < body.length; k++) {
      unit ^= (body.charCodeAt(k) & 0xff) << 8;
      for (let i = 0; i < 8; i++) unit = unit & 0x8000 ? ((unit << 1) ^ 0x1021) & 0xffff : (unit << 1) & 0xffff;
    }
    expect(decodeKhqr(body + unit.toString(16).toUpperCase().padStart(4, '0')).alternateLanguage['01']).toBe('ក');
  });
});
