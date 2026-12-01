import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from 'image-size';
import { measureImageBuffer, measurePublicImage } from './public-image-size';

const COVER = '/images/antelope-canyon.jpg';

/**
 * A JPEG header stored at width×height with an EXIF orientation tag: an APP1
 * block (big-endian TIFF, one IFD entry, tag 274) and the SOF0 frame size,
 * which is all image-size reads.
 */
function exifJpeg(width: number, height: number, orientation: number): Uint8Array {
  const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, ...be16(34), 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8,
    0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, ...be16(orientation), 0, 0, 0, 0, 0, 0,
    0xff, 0xc0, ...be16(17), 8, ...be16(height), ...be16(width), 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1,
    0xff, 0xd9,
  ]);
}

describe('measureImageBuffer', () => {
  test('a JPEG turned a quarter turn by EXIF orientation 5–8 has its size swapped', () => {
    // Stored landscape, shown portrait: a camera photo taken upright.
    for (const orientation of [5, 6, 7, 8]) {
      expect(measureImageBuffer(exifJpeg(80, 40, orientation))).toEqual({ width: 40, height: 80 });
    }
  });

  test('orientations 1–4 (none, or flips and a half turn) keep the stored size', () => {
    for (const orientation of [1, 2, 3, 4]) {
      expect(measureImageBuffer(exifJpeg(80, 40, orientation))).toEqual({ width: 80, height: 40 });
    }
  });

  test('bytes that are not an image have no size', () => {
    expect(measureImageBuffer(new TextEncoder().encode('{"not": "an image"}'))).toBeUndefined();
  });
});

describe('measurePublicImage', () => {
  test('reads the size of an image in public/', () => {
    const { width, height } = imageSize(fs.readFileSync(path.join('public', COVER)));
    expect(measurePublicImage(COVER)).toEqual({ width, height });
  });

  test('normalizes the site path before reading', () => {
    expect(measurePublicImage('/images/../images/antelope-canyon.jpg')).toEqual(measurePublicImage(COVER));
  });

  test('has no size without a local file to read', () => {
    expect(measurePublicImage(undefined)).toBeUndefined();
    expect(measurePublicImage('/images/not-on-this-site.jpg')).toBeUndefined();
    // Never fetched: a CDN or external image has no size at build time.
    expect(measurePublicImage('https://cdn.example.org/images/antelope-canyon.jpg')).toBeUndefined();
    expect(measurePublicImage('//cdn.example.org/images/antelope-canyon.jpg')).toBeUndefined();
    expect(measurePublicImage('text:Hello')).toBeUndefined();
  });

  test('a query or fragment is not measured by default: on a CDN it may resize the image', () => {
    expect(measurePublicImage(`${COVER}?v=2`)).toBeUndefined();
    expect(measurePublicImage(`${COVER}#x`)).toBeUndefined();
  });

  test('with ignoreQuery, a cache-busted site image is measured by its path', () => {
    expect(measurePublicImage(`${COVER}?v=2`, { ignoreQuery: true })).toEqual(measurePublicImage(COVER));
    expect(measurePublicImage(`${COVER}#x`, { ignoreQuery: true })).toEqual(measurePublicImage(COVER));
  });

  test('ignoreQuery never lets a query steer the file read', () => {
    expect(measurePublicImage('/images/missing.jpg?/../antelope-canyon.jpg', { ignoreQuery: true })).toBeUndefined();
    expect(measurePublicImage('/../package.json?v=1', { ignoreQuery: true })).toBeUndefined();
  });

  test('a path climbing out of the site is not read', () => {
    expect(measurePublicImage('/../package.json')).toBeUndefined();
  });

  test('a file that is not an image has no size', () => {
    expect(measurePublicImage('/next-image-export-optimizer-hashes.json')).toBeUndefined();
  });
});
