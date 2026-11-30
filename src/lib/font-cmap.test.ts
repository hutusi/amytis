import { describe, expect, test } from 'bun:test';
import { readCmap } from './font-cmap';

type Subtable = { platform: number; encoding: number; body: Uint8Array };

class Writer {
  bytes: number[] = [];
  u16(v: number) {
    this.bytes.push((v >> 8) & 0xff, v & 0xff);
    return this;
  }
  u32(v: number) {
    return this.u16(Math.floor(v / 0x10000)).u16(v & 0xffff);
  }
  raw(data: Uint8Array | number[]) {
    this.bytes.push(...data);
    return this;
  }
  done() {
    return Uint8Array.from(this.bytes);
  }
}

/** A font holding nothing but the given table, `cmap` by default. */
function sfnt(subtables: Subtable[], tag = 'cmap'): Uint8Array {
  const cmap = new Writer().u16(0).u16(subtables.length);
  let offset = 4 + subtables.length * 8;
  for (const { platform, encoding, body } of subtables) {
    cmap.u16(platform).u16(encoding).u32(offset);
    offset += body.length;
  }
  for (const { body } of subtables) cmap.raw(body);
  const table = cmap.done();
  return new Writer()
    .u32(0x00010000).u16(1).u16(0).u16(0).u16(0)
    .raw([...tag].map((c) => c.charCodeAt(0))).u32(0).u32(28).u32(table.length)
    .raw(table)
    .done();
}

function format12(groups: Array<[start: number, end: number, startGlyph: number]>): Uint8Array {
  const w = new Writer().u16(12).u16(0).u32(16 + groups.length * 12).u32(0).u32(groups.length);
  for (const [start, end, glyph] of groups) w.u32(start).u32(end).u32(glyph);
  return w.done();
}

/** Segments map by idDelta, or through glyphIdArray when `glyphs` is given. */
function format4(segments: Array<{ start: number; end: number; delta?: number; glyphs?: number[] }>): Uint8Array {
  const segs = [...segments, { start: 0xffff, end: 0xffff, delta: 1 }];
  const n = segs.length;
  const glyphArray: number[] = [];
  const rangeOffsets = segs.map((seg, i) => {
    if (!('glyphs' in seg) || !seg.glyphs) return 0;
    const offset = 2 * (n - i) + 2 * glyphArray.length;
    glyphArray.push(...seg.glyphs);
    return offset;
  });
  const w = new Writer().u16(4).u16(16 + n * 8 + glyphArray.length * 2).u16(0).u16(n * 2).u16(0).u16(0).u16(0);
  for (const seg of segs) w.u16(seg.end);
  w.u16(0);
  for (const seg of segs) w.u16(seg.start);
  for (const seg of segs) w.u16((seg.delta ?? 0) & 0xffff);
  for (const offset of rangeOffsets) w.u16(offset);
  for (const glyph of glyphArray) w.u16(glyph);
  return w.done();
}

const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b);

describe('readCmap', () => {
  test('reads format 12 groups, including code points beyond the BMP', () => {
    const font = sfnt([{ platform: 3, encoding: 10, body: format12([[0x41, 0x43, 1], [0x20000, 0x20001, 10]]) }]);
    expect(sorted(readCmap(font))).toEqual([0x41, 0x42, 0x43, 0x20000, 0x20001]);
  });

  test('a format 12 code point on glyph 0 (.notdef) is not covered', () => {
    const font = sfnt([{ platform: 3, encoding: 10, body: format12([[0x30, 0x31, 0]]) }]);
    expect(sorted(readCmap(font))).toEqual([0x31]);
  });

  test('reads format 4 segments mapped by idDelta', () => {
    const font = sfnt([{ platform: 3, encoding: 1, body: format4([{ start: 0x61, end: 0x63, delta: 1 - 0x61 }]) }]);
    expect(sorted(readCmap(font))).toEqual([0x61, 0x62, 0x63]);
  });

  test('reads format 4 segments mapped through glyphIdArray, skipping glyph 0', () => {
    const font = sfnt([
      { platform: 3, encoding: 1, body: format4([{ start: 0x4e00, end: 0x4e02, glyphs: [5, 0, 7] }]) },
    ]);
    expect(sorted(readCmap(font))).toEqual([0x4e00, 0x4e02]);
  });

  test('a format 4 delta that lands on glyph 0 is not covered', () => {
    const font = sfnt([{ platform: 0, encoding: 3, body: format4([{ start: 0x70, end: 0x71, delta: -0x70 }]) }]);
    expect(sorted(readCmap(font))).toEqual([0x71]);
  });

  test('prefers the full-Unicode format 12 subtable over format 4', () => {
    const font = sfnt([
      { platform: 3, encoding: 1, body: format4([{ start: 0x61, end: 0x61, delta: 1 - 0x61 }]) },
      { platform: 3, encoding: 10, body: format12([[0x41, 0x41, 1]]) },
    ]);
    expect(sorted(readCmap(font))).toEqual([0x41]);
  });

  test('throws when the font has no Unicode subtable it can read', () => {
    const macRoman = new Writer().u16(0).u16(262).u16(0).raw(new Array(256).fill(0)).done();
    expect(() => readCmap(sfnt([{ platform: 1, encoding: 0, body: macRoman }]))).toThrow(
      'font has no Unicode cmap in format 12 or 4 (found (1,0) format 0)',
    );
  });

  test('throws when the font has no cmap table', () => {
    expect(() => readCmap(sfnt([], 'name'))).toThrow('font has no cmap table');
  });
});
