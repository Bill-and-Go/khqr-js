import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import { KhqrImageError, encodeKhqr } from '../src/index';
import { khqrImage } from '../src/image';

const input = { accountId: 'lotus_lime@aclb', merchantName: 'Lotus & Lime', amount: 450, currency: 'USD', createdAt: 1763190000000, expiresAt: 1763190300000 };
const text = encodeKhqr(input);

/** What a camera would read off a PNG. */
function scan(png: Uint8Array): string | null {
  const image = PNG.sync.read(Buffer.from(png));
  return jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data ?? null;
}

describe('khqrImage', () => {
  it('draws a PNG that scans as the KHQR text', async () => {
    const png = await khqrImage(text, { type: 'png', as: 'bytes', size: 300 });
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(PNG.sync.read(Buffer.from(png)).width).toBe(300);
    expect(scan(png)).toBe(text);
  });

  it('makes the text first when given what makes it', async () => {
    const png = await khqrImage(input, { as: 'bytes' });
    expect(scan(png)).toBe(text);
  });

  it('gives a PNG data URL by default', async () => {
    const url = await khqrImage(text);
    expect(url).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
    expect(scan(Buffer.from(url.split(',')[1]!, 'base64'))).toBe(text);
  });

  it('draws SVG, as bytes or a data URL', async () => {
    const bytes = await khqrImage(text, { type: 'svg', as: 'bytes', margin: 2 });
    const svg = Buffer.from(bytes).toString('utf8');
    expect(svg).toMatch(/^<svg[^>]*xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    const url = await khqrImage(text, { type: 'svg', as: 'dataUrl' });
    expect(url.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(Buffer.from(url.split(',')[1]!, 'base64').toString('utf8')).toBe(Buffer.from(await khqrImage(text, { type: 'svg', as: 'bytes' })).toString('utf8'));
  });

  it('refuses what it cannot draw, as a KhqrImageError', async () => {
    await expect(khqrImage('')).rejects.toThrow(KhqrImageError);
    await expect(khqrImage(text, { size: 0 })).rejects.toThrow(KhqrImageError);
    await expect(khqrImage(text, { margin: -1 })).rejects.toThrow(KhqrImageError);
    await expect(khqrImage(text, { type: 'gif' as 'png' })).rejects.toThrow(KhqrImageError);
    await expect(khqrImage(text, { errorCorrection: 'X' as 'M' })).rejects.toThrow(KhqrImageError);
    await expect(khqrImage('x'.repeat(5000))).rejects.toThrow(KhqrImageError);
  });
});
