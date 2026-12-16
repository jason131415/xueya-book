import { describe, expect, it } from 'vitest';
import {
  extractDateFromCapacitorExif,
  extractDateFromFilename,
  extractExifDateFromBuffer,
  parseExifDateString,
} from './photoMetadata';

function buildMinimalExifJpeg(dateStr: string): ArrayBuffer {
  // Construct valid JPEG SOI + APP1 Exif (Little-Endian TIFF with IFD0 DateTime tag 0x0132)
  const dateBytes = new TextEncoder().encode(`${dateStr}\0`); // 20 bytes
  // TIFF header (8) + IFD0 count (2) + 1 entry (12) + nextIFD (4) = 26, then date string at offset 26
  const tiffLen = 26 + dateBytes.length;
  const app1PayloadLen = 6 + tiffLen; // "Exif\0\0" + TIFF
  const totalLen = 2 + 2 + 2 + app1PayloadLen + 2; // SOI + APP1 marker + len + payload + EOI
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);

  view.setUint16(0, 0xffd8, false); // SOI
  view.setUint16(2, 0xffe1, false); // APP1
  view.setUint16(4, app1PayloadLen + 2, false);
  // "Exif\0\0"
  u8.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);

  const tiff = 12;
  view.setUint16(tiff, 0x4949, false); // 'II' little-endian
  view.setUint16(tiff + 2, 42, true);
  view.setUint32(tiff + 4, 8, true); // IFD0 offset = 8

  const ifd0 = tiff + 8;
  view.setUint16(ifd0, 1, true); // 1 entry
  view.setUint16(ifd0 + 2, 0x0132, true); // DateTime tag
  view.setUint16(ifd0 + 4, 2, true); // ASCII
  view.setUint32(ifd0 + 6, dateBytes.length, true);
  view.setUint32(ifd0 + 10, 26, true); // offset from tiff start
  view.setUint32(ifd0 + 14, 0, true); // next IFD

  u8.set(dateBytes, tiff + 26);
  view.setUint16(totalLen - 2, 0xffd9, false); // EOI
  return buf;
}

describe('photoMetadata (照片拍摄时间提取)', () => {
  it('parses standard EXIF date string', () => {
    const d = parseExifDateString('2026:12:06 07:35:12');
    expect(d).not.toBeNull();
    expect(d!.getFullYear()).toBe(2026);
    expect(d!.getMonth()).toBe(11);
    expect(d!.getDate()).toBe(6);
    expect(d!.getHours()).toBe(7);
    expect(d!.getMinutes()).toBe(35);
  });

  it('extracts EXIF DateTime from JPEG binary buffer', () => {
    const jpeg = buildMinimalExifJpeg('2026:12:05 19:42:08');
    const d = extractExifDateFromBuffer(jpeg);
    expect(d).not.toBeNull();
    expect(d!.getFullYear()).toBe(2026);
    expect(d!.getDate()).toBe(5);
    expect(d!.getHours()).toBe(19);
    expect(d!.getMinutes()).toBe(42);
  });

  it('extracts timestamp from Capacitor exif object', () => {
    const res = extractDateFromCapacitorExif({ DateTimeOriginal: '2026:12:06 12:18:00' });
    expect(res?.source).toBe('exif');
    expect(new Date(res!.iso).getHours()).toBe(12);
  });

  it('extracts date from Android camera and WeChat filenames', () => {
    const d1 = extractDateFromFilename('IMG_20261205_073512.jpg');
    expect(d1).not.toBeNull();
    expect(d1!.getHours()).toBe(7);
    expect(d1!.getMinutes()).toBe(35);

    const d2 = extractDateFromFilename('Screenshot_2026-12-06-20-15-30.png');
    expect(d2).not.toBeNull();
    expect(d2!.getHours()).toBe(20);

    const targetMs = new Date(2026, 11, 6, 8, 25, 0).getTime();
    const d3 = extractDateFromFilename(`mmexport${targetMs}.jpg`);
    expect(d3).not.toBeNull();
    expect(d3!.getHours()).toBe(8);
    expect(d3!.getMinutes()).toBe(25);
  });
});
