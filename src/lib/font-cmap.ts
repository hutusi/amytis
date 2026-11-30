/**
 * The code points an OpenType or TrueType font can draw, read from its `cmap`
 * table. The share-card renderer (`src/lib/og-card.tsx`) uses it to name the
 * characters its bundled fonts lack before next/og goes looking for them.
 */

type Subtable = { platform: number; encoding: number; offset: number; format: number };

/** Prefer the full-Unicode format 12, then the BMP-only format 4. */
function pickSubtable(subtables: Subtable[]): Subtable | undefined {
  const find = (format: number, ids: Array<[number, number]>) =>
    subtables.find((s) => s.format === format && ids.some(([p, e]) => s.platform === p && (e < 0 || s.encoding === e)));
  return (
    find(12, [[3, 10], [0, 4], [0, 6]]) ??
    find(4, [[3, 1], [0, -1]])
  );
}

function readFormat12(view: DataView, at: number, out: Set<number>): void {
  const groups = view.getUint32(at + 12);
  for (let g = 0; g < groups; g++) {
    const base = at + 16 + g * 12;
    const start = view.getUint32(base);
    const end = view.getUint32(base + 4);
    const startGlyph = view.getUint32(base + 8);
    for (let cp = start; cp <= end; cp++) if (startGlyph + (cp - start) !== 0) out.add(cp);
  }
}

function readFormat4(view: DataView, at: number, out: Set<number>): void {
  const segCount = view.getUint16(at + 6) / 2;
  const endCodes = at + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  const idDeltas = startCodes + segCount * 2;
  const idRangeOffsets = idDeltas + segCount * 2;
  for (let i = 0; i < segCount; i++) {
    const end = view.getUint16(endCodes + i * 2);
    const start = view.getUint16(startCodes + i * 2);
    const delta = view.getUint16(idDeltas + i * 2);
    const rangeOffsetAt = idRangeOffsets + i * 2;
    const rangeOffset = view.getUint16(rangeOffsetAt);
    for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
      let glyph: number;
      if (rangeOffset === 0) {
        glyph = (cp + delta) & 0xffff;
      } else {
        glyph = view.getUint16(rangeOffsetAt + rangeOffset + (cp - start) * 2);
        if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
      }
      if (glyph !== 0) out.add(cp);
    }
  }
}

/** Code points the font maps to a real glyph (not `.notdef`). Throws on a font with no Unicode cmap it can read. */
export function readCmap(data: Uint8Array): Set<number> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const numTables = view.getUint16(4);
  let cmap = -1;
  for (let t = 0; t < numTables; t++) {
    const record = 12 + t * 16;
    const tag = String.fromCharCode(...data.subarray(record, record + 4));
    if (tag === 'cmap') cmap = view.getUint32(record + 8);
  }
  if (cmap < 0) throw new Error('font has no cmap table');

  const subtables: Subtable[] = [];
  const count = view.getUint16(cmap + 2);
  for (let s = 0; s < count; s++) {
    const record = cmap + 4 + s * 8;
    const offset = cmap + view.getUint32(record + 4);
    subtables.push({
      platform: view.getUint16(record),
      encoding: view.getUint16(record + 2),
      offset,
      format: view.getUint16(offset),
    });
  }

  const subtable = pickSubtable(subtables);
  if (!subtable) {
    const found = subtables.map((s) => `(${s.platform},${s.encoding}) format ${s.format}`).join(', ');
    throw new Error(`font has no Unicode cmap in format 12 or 4 (found ${found || 'none'})`);
  }
  const out = new Set<number>();
  if (subtable.format === 12) readFormat12(view, subtable.offset, out);
  else readFormat4(view, subtable.offset, out);
  return out;
}
