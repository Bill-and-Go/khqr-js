import QRCode from 'qrcode';
import { encodeKhqr, type KhqrInput } from './encode.js';
import { KhqrImageError } from './errors.js';
import { utf8 } from './md5.js';

/**
 * @bill-and-go/khqr/image (#1687): a KHQR drawn as a picture, from its text (or from what makes the
 * text). Drawn with `qrcode`, a dependency of this package installed with it; only this subpath loads
 * it, so the core stays free of it. The PHP twin is `Khqr::image` (drawn with chillerlan/php-qrcode),
 * with the same options and defaults.
 *
 * SVG works everywhere. PNG is drawn by `qrcode`'s Node renderer in Node, and by a canvas in a
 * browser; React Native has neither, so draw SVG there.
 */

export type KhqrImageType = 'png' | 'svg';
export type KhqrImageAs = 'bytes' | 'dataUrl';

export interface KhqrImageOptions {
  /** `png` (the default) or `svg`. */
  type?: KhqrImageType;
  /** `dataUrl` (the default): a `data:` URL an `<img>` shows as it is; `bytes`: the file itself. */
  as?: KhqrImageAs;
  /** The image's width and height in pixels (PNG) or user units (SVG). 512 unless given. */
  size?: number;
  /** The quiet zone around the code, in modules. 4 unless given, as the QR standard asks. */
  margin?: number;
  /** How much of the code may be lost and still read. `M` unless given. */
  errorCorrection?: 'L' | 'M' | 'Q' | 'H';
}

const DEFAULT_SIZE = 512;
const DEFAULT_MARGIN = 4;

/** Base64 of bytes, without `Buffer` or `btoa` (neither is everywhere). */
function base64(bytes: Uint8Array): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += abc[a >> 2]! + abc[((a & 3) << 4) | ((b ?? 0) >> 4)]!;
    out += b === undefined ? '=' : abc[((b & 15) << 2) | ((c ?? 0) >> 6)]!;
    out += c === undefined ? '=' : abc[c & 63]!;
  }
  return out;
}

/** The bytes of a base64 `data:` URL. */
function fromDataUrl(url: string): Uint8Array {
  const data = url.slice(url.indexOf(',') + 1);
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = data.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let n = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => (i + k < clean.length ? abc.indexOf(clean[i + k]!) : 0));
    const triple = (v[0]! << 18) | (v[1]! << 12) | (v[2]! << 6) | v[3]!;
    if (n < out.length) out[n++] = (triple >> 16) & 255;
    if (n < out.length && i + 2 < clean.length) out[n++] = (triple >> 8) & 255;
    if (n < out.length && i + 3 < clean.length) out[n++] = triple & 255;
  }
  return out.subarray(0, n);
}

/** Node's `qrcode` has `toBuffer`; its browser build does not. */
type WithBuffer = { toBuffer?: (text: string, options: object) => Promise<Uint8Array & { toString(encoding: 'base64'): string }> };

/**
 * A KHQR as an image. `source` is the KHQR text, or a `KhqrInput` it is made from first
 * (`encodeKhqr`). The image is always drawn from the text, so it scans as exactly that text.
 */
export function khqrImage(source: string | KhqrInput, options: KhqrImageOptions & { as: 'bytes' }): Promise<Uint8Array>;
export function khqrImage(source: string | KhqrInput, options?: KhqrImageOptions & { as?: 'dataUrl' }): Promise<string>;
export function khqrImage(source: string | KhqrInput, options?: KhqrImageOptions): Promise<string | Uint8Array>;
export async function khqrImage(source: string | KhqrInput, options: KhqrImageOptions = {}): Promise<string | Uint8Array> {
  const text = typeof source === 'string' ? source : encodeKhqr(source);
  const type = options.type ?? 'png';
  const as = options.as ?? 'dataUrl';
  const size = options.size ?? DEFAULT_SIZE;
  const margin = options.margin ?? DEFAULT_MARGIN;
  const errorCorrection = options.errorCorrection ?? 'M';
  if (text === '') throw new KhqrImageError('There is no KHQR text to draw');
  if (type !== 'png' && type !== 'svg') throw new KhqrImageError(`A KHQR image is a png or an svg, not ${String(type)}`);
  if (as !== 'bytes' && as !== 'dataUrl') throw new KhqrImageError(`A KHQR image comes as bytes or a dataUrl, not ${String(as)}`);
  if (!Number.isInteger(size) || size < 1 || !Number.isInteger(margin) || margin < 0) {
    throw new KhqrImageError('A KHQR image needs a whole size of 1 or more and a whole margin of 0 or more');
  }
  if (!['L', 'M', 'Q', 'H'].includes(errorCorrection)) throw new KhqrImageError(`Error correction is L, M, Q or H, not ${String(errorCorrection)}`);
  const drawing = { width: size, margin, errorCorrectionLevel: errorCorrection };

  try {
    if (type === 'svg') {
      const svg = await QRCode.toString(text, { ...drawing, type: 'svg' });
      return as === 'bytes' ? utf8(svg) : `data:image/svg+xml;base64,${base64(utf8(svg))}`;
    }

    const toBuffer = (QRCode as unknown as WithBuffer).toBuffer;
    if (typeof toBuffer === 'function') {
      const png = await toBuffer.call(QRCode, text, { ...drawing, type: 'png' });
      const bytes = new Uint8Array(png.buffer, png.byteOffset, png.byteLength);
      return as === 'bytes' ? bytes : `data:image/png;base64,${base64(bytes)}`;
    }
    const url = await QRCode.toDataURL(text, { ...drawing, type: 'image/png' });
    return as === 'bytes' ? fromDataUrl(url) : url;
  } catch (e) {
    throw new KhqrImageError(`The KHQR could not be drawn: ${e instanceof Error ? e.message : String(e)}`);
  }
}
