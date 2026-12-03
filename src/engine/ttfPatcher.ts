const MAX_CMAP_CHARS = 512 * 1024;
const MAX_BFRANGE_SPAN = 4096;
const MAX_CMAP_ENTRIES = 65_535;

export function parseToUnicodeCMap(toUnicode: string): Map<number, number> {
  const cidToUni = new Map<number, number>();
  if (!toUnicode || toUnicode.length > MAX_CMAP_CHARS) return cidToUni;

  // Parse beginbfchar ... endbfchar
  const bfcharBlocks = toUnicode.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const blk of bfcharBlocks) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      if (cidToUni.size >= MAX_CMAP_ENTRIES) return cidToUni;
      const cid = parseInt(m[1], 16);
      const uni = parseInt(m[2], 16);
      if (cid >= 0 && cid <= 0xffff && uni >= 0x20 && uni <= 0xffff && !cidToUni.has(cid)) {
        cidToUni.set(cid, uni);
      }
    }
  }

  // Parse beginbfrange ... endbfrange
  const bfrangeBlocks = toUnicode.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
  for (const blk of bfrangeBlocks) {
    const body = blk[1];
    // Array form: <start> <end> [<u1> <u2> ...]
    for (const m of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([^\]]+)\]/g)) {
      const start = parseInt(m[1], 16);
      const rawEnd = parseInt(m[2], 16);
      if (!Number.isFinite(start) || !Number.isFinite(rawEnd) || start < 0 || rawEnd < start) continue;
      const end = Math.min(rawEnd, 0xffff, start + MAX_BFRANGE_SPAN);
      const vals = Array.from(m[3].matchAll(/<([0-9a-fA-F]+)>/g)).map((x) => parseInt(x[1], 16));
      for (let cid = start, i = 0; cid <= end && i < vals.length; cid++, i++) {
        if (cidToUni.size >= MAX_CMAP_ENTRIES) return cidToUni;
        if (vals[i] >= 0x20 && vals[i] <= 0xffff && !cidToUni.has(cid)) {
          cidToUni.set(cid, vals[i]);
        }
      }
    }
    // Increment form: <start> <end> <uniStart>
    for (const m of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const start = parseInt(m[1], 16);
      const rawEnd = parseInt(m[2], 16);
      let uni = parseInt(m[3], 16);
      if (!Number.isFinite(start) || !Number.isFinite(rawEnd) || !Number.isFinite(uni) || start < 0 || rawEnd < start) {
        continue;
      }
      const end = Math.min(rawEnd, 0xffff, start + MAX_BFRANGE_SPAN);
      for (let cid = start; cid <= end; cid++, uni++) {
        if (cidToUni.size >= MAX_CMAP_ENTRIES) return cidToUni;
        if (uni >= 0x20 && uni <= 0xffff && !cidToUni.has(cid)) {
          cidToUni.set(cid, uni);
        }
      }
    }
  }

  return cidToUni;
}

function buildCmapFormat4Table(uniToGid: Map<number, number>): Uint8Array {
  const entries = [...uniToGid.entries()].sort((a, b) => a[0] - b[0]);
  const segs: Array<{ start: number; end: number; delta: number }> = [];

  for (const [u, g] of entries) {
    const last = segs[segs.length - 1];
    const delta = (g - u) & 0xffff;
    if (last && last.end + 1 === u && last.delta === delta) {
      last.end = u;
    } else {
      segs.push({ start: u, end: u, delta });
    }
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });

  const segCount = segs.length;
  const subLen = 14 + 2 + segCount * 8;
  const buf = new Uint8Array(12 + subLen);
  const dv = new DataView(buf.buffer);

  dv.setUint16(0, 0); // cmap version
  dv.setUint16(2, 1); // numTables
  dv.setUint16(4, 3); // Windows platform
  dv.setUint16(6, 1); // Unicode BMP
  dv.setUint32(8, 12); // subtable offset

  let o = 12;
  dv.setUint16(o, 4); // format 4
  dv.setUint16(o + 2, subLen);
  dv.setUint16(o + 4, 0);
  dv.setUint16(o + 6, segCount * 2);
  const log2 = Math.floor(Math.log2(segCount));
  const sr = 2 * Math.pow(2, log2);
  dv.setUint16(o + 8, sr);
  dv.setUint16(o + 10, log2);
  dv.setUint16(o + 12, segCount * 2 - sr);
  o += 14;

  segs.forEach((s, i) => dv.setUint16(o + i * 2, s.end));
  o += segCount * 2 + 2; // + reservedPad
  segs.forEach((s, i) => dv.setUint16(o + i * 2, s.start));
  o += segCount * 2;
  segs.forEach((s, i) => dv.setUint16(o + i * 2, s.delta));

  return buf;
}

function buildNameTable(fontName: string): Uint8Array {
  const safeName = (fontName || 'PapelleEmbedded').replace(/[^a-zA-Z0-9._-]/g, '') || 'PapelleEmbedded';
  const enc = new Uint8Array(safeName.length * 2);
  for (let i = 0; i < safeName.length; i++) {
    enc[i * 2] = 0;
    enc[i * 2 + 1] = safeName.charCodeAt(i) & 0xff;
  }
  const ids = [1, 2, 4, 6];
  const hdr = 6 + ids.length * 12;
  const buf = new Uint8Array(hdr + enc.length);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, 0);
  dv.setUint16(2, ids.length);
  dv.setUint16(4, hdr);
  ids.forEach((id, i) => {
    const r = 6 + i * 12;
    dv.setUint16(r, 3);
    dv.setUint16(r + 2, 1);
    dv.setUint16(r + 4, 0x0409);
    dv.setUint16(r + 6, id);
    dv.setUint16(r + 8, enc.length);
    dv.setUint16(r + 10, 0);
  });
  buf.set(enc, hdr);
  return buf;
}

function buildOS2Table(ascender = 750, descender = -250): Uint8Array {
  const buf = new Uint8Array(78);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, 1); // version
  dv.setInt16(2, 500); // xAvgCharWidth
  dv.setUint16(4, 400); // usWeightClass
  dv.setUint16(6, 5); // usWidthClass
  dv.setInt16(68, ascender); // sTypoAscender
  dv.setInt16(70, descender); // sTypoDescender
  dv.setUint16(74, Math.max(0, ascender)); // usWinAscent
  dv.setUint16(76, Math.max(0, -descender)); // usWinDescent
  return buf;
}

function buildPostTable(): Uint8Array {
  const buf = new Uint8Array(32);
  new DataView(buf.buffer).setUint32(0, 0x00030000);
  return buf;
}

export function repairSubsetTtfWithToUnicode(
  ttfBytes: Uint8Array,
  toUnicodeText: string,
  fontName: string,
  cidToGidBytes?: Uint8Array
): Uint8Array {
  try {
    if (ttfBytes.length < 16) return ttfBytes;
    const dv = new DataView(ttfBytes.buffer, ttfBytes.byteOffset, ttfBytes.byteLength);
    const sfntVer = dv.getUint32(0);
    // Only TrueType sfnt (0x00010000 or 'true' or 'OTTO')
    if (sfntVer !== 0x00010000 && sfntVer !== 0x74727565 && sfntVer !== 0x4f54544f) {
      return ttfBytes;
    }

    const numTables = dv.getUint16(4);
    if (numTables === 0 || numTables > 64 || 12 + numTables * 16 > ttfBytes.length) {
      return ttfBytes;
    }

    const tableMap = new Map<string, Uint8Array>();
    for (let i = 0; i < numTables; i++) {
      const off = 12 + i * 16;
      const tag = String.fromCharCode(
        ttfBytes[off],
        ttfBytes[off + 1],
        ttfBytes[off + 2],
        ttfBytes[off + 3]
      );
      const tOff = dv.getUint32(off + 8);
      const tLen = dv.getUint32(off + 12);
      if (tOff + tLen <= ttfBytes.length) {
        tableMap.set(tag, ttfBytes.slice(tOff, tOff + tLen));
      }
    }

    const hasAllRequired =
      tableMap.has('cmap') &&
      tableMap.has('name') &&
      tableMap.has('OS/2') &&
      tableMap.has('post');
    if (hasAllRequired) return ttfBytes;

    // Build cmap from ToUnicode if missing
    if (!tableMap.has('cmap') && toUnicodeText) {
      const cidToUni = parseToUnicodeCMap(toUnicodeText);
      const uniToGid = new Map<number, number>();
      for (const [cid, uni] of cidToUni.entries()) {
        let gid = cid;
        if (cidToGidBytes && cid * 2 + 1 < cidToGidBytes.length) {
          gid = (cidToGidBytes[cid * 2] << 8) | cidToGidBytes[cid * 2 + 1];
        }
        if (!uniToGid.has(uni)) uniToGid.set(uni, gid);
      }
      if (uniToGid.size > 0) {
        tableMap.set('cmap', buildCmapFormat4Table(uniToGid));
      }
    }

    if (!tableMap.has('name')) {
      tableMap.set('name', buildNameTable(fontName));
    }
    if (!tableMap.has('OS/2')) {
      let asc = 750;
      let desc = -250;
      const hhea = tableMap.get('hhea');
      if (hhea && hhea.length >= 8) {
        const hdv = new DataView(hhea.buffer, hhea.byteOffset, hhea.byteLength);
        asc = hdv.getInt16(4);
        desc = hdv.getInt16(6);
      }
      tableMap.set('OS/2', buildOS2Table(asc, desc));
    }
    if (!tableMap.has('post')) {
      tableMap.set('post', buildPostTable());
    }

    const tables = [...tableMap.entries()]
      .map(([tag, data]) => ({ tag, data }))
      .sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

    const headerSize = 12 + tables.length * 16;
    const pad4 = (n: number) => (n + 3) & ~3;
    let total = headerSize;
    for (const t of tables) total += pad4(t.data.length);

    const out = new Uint8Array(total);
    const odv = new DataView(out.buffer);
    odv.setUint32(0, sfntVer);
    odv.setUint16(4, tables.length);
    const log2 = Math.floor(Math.log2(tables.length));
    const sr = Math.pow(2, log2) * 16;
    odv.setUint16(6, sr);
    odv.setUint16(8, log2);
    odv.setUint16(10, tables.length * 16 - sr);

    let dataOff = headerSize;
    tables.forEach((t, i) => {
      const recOff = 12 + i * 16;
      for (let c = 0; c < 4; c++) out[recOff + c] = t.tag.charCodeAt(c);
      odv.setUint32(recOff + 4, 0);
      odv.setUint32(recOff + 8, dataOff);
      odv.setUint32(recOff + 12, t.data.length);
      out.set(t.data, dataOff);
      dataOff += pad4(t.data.length);
    });

    return out;
  } catch {
    return ttfBytes;
  }
}
