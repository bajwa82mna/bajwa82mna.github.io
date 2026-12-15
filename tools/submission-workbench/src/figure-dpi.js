export const MAX_FIGURES = 10;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_DIMENSION_PX = 12000;
export const MAX_MEGAPIXELS = 80_000_000;
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function validateFigureMeta({ name = '', type = '', size = 0, width = 0, height = 0 }) {
  const lower = String(name).toLowerCase();
  if (lower.endsWith('.tif') || lower.endsWith('.tiff') || type === 'image/tiff') {
    return { ok: false, error: `${name || 'File'}: TIFF is not supported for browser Canvas preflight. Export a PNG or JPEG locally first.` };
  }
  if (!ALLOWED_MIME.has(type) && !/\.(png|jpe?g|webp)$/i.test(lower)) {
    return { ok: false, error: `${name || 'File'}: Unsupported format. Upload PNG, JPEG, or WebP images only.` };
  }
  if (size > MAX_FILE_BYTES) {
    return { ok: false, error: `${name}: Exceeds the 25 MB per-file safety cap.` };
  }
  if (!(width > 0 && height > 0)) {
    return { ok: false, error: `${name}: Could not decode valid image dimensions (file may be corrupt or not an image).` };
  }
  if (width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) {
    return { ok: false, error: `${name}: Dimensions (${width}×${height} px) exceed the 12,000 px per-edge limit.` };
  }
  if (width * height > MAX_MEGAPIXELS) {
    return { ok: false, error: `${name}: Pixel count (${((width * height) / 1e6).toFixed(1)} MP) exceeds the 80 MP safety cap.` };
  }
  return { ok: true, error: null };
}

export function evaluateFigureSpec({ widthPx, heightPx, targetWidthMm, targetDpi }) {
  const wPx = Number(widthPx);
  const hPx = Number(heightPx);
  const wMm = Number(targetWidthMm);
  const dpi = Number(targetDpi);
  if (!(wPx > 0 && hPx > 0 && wMm > 0 && dpi > 0)) {
    throw new Error('Positive image dimensions, column width (mm), and target DPI are required.');
  }
  const widthInches = wMm / 25.4;
  const effectiveDpi = Math.round(wPx / widthInches);
  const requiredWidthPx = Math.round(widthInches * dpi);
  const targetHeightMm = Math.round((hPx / wPx) * wMm * 10) / 10;
  const requiredHeightPx = Math.round((targetHeightMm / 25.4) * dpi);
  const needsUpscaling = wPx < requiredWidthPx;
  const exportWidthPx = needsUpscaling ? wPx : requiredWidthPx;
  const exportHeightPx = needsUpscaling ? hPx : requiredHeightPx;
  return {
    effectiveDpi,
    targetWidthMm: wMm,
    targetHeightMm,
    targetDpi: dpi,
    requiredWidthPx,
    requiredHeightPx,
    exportWidthPx,
    exportHeightPx,
    needsUpscaling,
    status: needsUpscaling ? 'Action Needed' : 'Checked — No Issues Found',
    message: needsUpscaling
      ? `Effective resolution is ${effectiveDpi} DPI at ${wMm} mm (needs ≥ ${dpi} DPI / ${requiredWidthPx} px wide). Avoid upscaling — re-export higher-resolution source or reduce print width.`
      : `Meets ${dpi} DPI at ${wMm} mm (${effectiveDpi} DPI native; exported clean at ${exportWidthPx}×${exportHeightPx} px with embedded ${dpi} DPI metadata and EXIF stripped).`,
  };
}

// CRC-32 table for PNG chunks
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function setPngDpi(pngBytes, dpi) {
  const src = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (src.length < 33 || sig.some((b, i) => src[i] !== b)) throw new Error('Invalid PNG binary.');
  const ppm = Math.round(Number(dpi) / 0.0254);

  const physChunk = new Uint8Array(4 + 4 + 9 + 4);
  const pv = new DataView(physChunk.buffer);
  pv.setUint32(0, 9, false);
  physChunk.set([112, 72, 89, 115], 4); // "pHYs"
  pv.setUint32(8, ppm, false);
  pv.setUint32(12, ppm, false);
  physChunk[16] = 1; // meters
  pv.setUint32(17, crc32(physChunk.subarray(4, 17)), false);

  const parts = [src.subarray(0, 8)];
  let offset = 8;
  let inserted = false;
  while (offset + 12 <= src.length) {
    const dv = new DataView(src.buffer, src.byteOffset + offset, 8);
    const len = dv.getUint32(0, false);
    const type = String.fromCharCode(src[offset + 4], src[offset + 5], src[offset + 6], src[offset + 7]);
    const chunkEnd = offset + 12 + len;
    if (chunkEnd > src.length) break;
    if (type !== 'pHYs') {
      parts.push(src.subarray(offset, chunkEnd));
      if (type === 'IHDR' && !inserted) {
        parts.push(physChunk);
        inserted = true;
      }
    }
    offset = chunkEnd;
  }
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

export function readPngDpi(pngBytes) {
  const src = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
  if (src.length < 33) return null;
  let offset = 8;
  while (offset + 12 <= src.length) {
    const dv = new DataView(src.buffer, src.byteOffset + offset, 8);
    const len = dv.getUint32(0, false);
    const type = String.fromCharCode(src[offset + 4], src[offset + 5], src[offset + 6], src[offset + 7]);
    if (type === 'pHYs' && len === 9 && offset + 21 <= src.length) {
      const data = new DataView(src.buffer, src.byteOffset + offset + 8, 9);
      const xPpm = data.getUint32(0, false);
      const yPpm = data.getUint32(4, false);
      const unit = data.getUint8(8);
      if (unit === 1) return { xDpi: Math.round(xPpm * 0.0254), yDpi: Math.round(yPpm * 0.0254), unit: 'meters' };
      return null;
    }
    offset += 12 + len;
  }
  return null;
}

export function setJpegDpi(jpegBytes, dpi) {
  const src = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes);
  if (src.length < 4 || src[0] !== 0xff || src[1] !== 0xd8) throw new Error('Invalid JPEG binary.');
  const targetDpi = Math.max(1, Math.min(65535, Math.round(Number(dpi))));
  // Check if APP0 JFIF already follows SOI
  if (src.length >= 20 && src[2] === 0xff && src[3] === 0xe0 &&
      src[6] === 0x4a && src[7] === 0x46 && src[8] === 0x49 && src[9] === 0x46 && src[10] === 0x00) {
    const out = new Uint8Array(src);
    out[13] = 1; // dots per inch
    out[14] = (targetDpi >> 8) & 0xff;
    out[15] = targetDpi & 0xff;
    out[16] = (targetDpi >> 8) & 0xff;
    out[17] = targetDpi & 0xff;
    return out;
  }
  // Insert a clean 18-byte JFIF APP0 segment immediately after SOI (FF D8)
  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01,
    0x01, // dots per inch
    (targetDpi >> 8) & 0xff, targetDpi & 0xff,
    (targetDpi >> 8) & 0xff, targetDpi & 0xff,
    0x00, 0x00,
  ]);
  const out = new Uint8Array(src.length + app0.length);
  out.set(src.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(src.subarray(2), 2 + app0.length);
  return out;
}

export function readJpegDpi(jpegBytes) {
  const src = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes);
  if (src.length < 20 || src[0] !== 0xff || src[1] !== 0xd8) return null;
  let pos = 2;
  while (pos + 4 < src.length && src[pos] === 0xff) {
    const marker = src[pos + 1];
    if (marker === 0xda) break; // SOS
    const segLen = (src[pos + 2] << 8) | src[pos + 3];
    if (marker === 0xe0 && segLen >= 16 &&
        src[pos + 4] === 0x4a && src[pos + 5] === 0x46 && src[pos + 6] === 0x49 && src[pos + 7] === 0x46 && src[pos + 8] === 0x00) {
      const units = src[pos + 11];
      const x = (src[pos + 12] << 8) | src[pos + 13];
      const y = (src[pos + 14] << 8) | src[pos + 15];
      if (units === 1) return { xDpi: x, yDpi: y, unit: 'dpi' };
      if (units === 2) return { xDpi: Math.round(x * 2.54), yDpi: Math.round(y * 2.54), unit: 'dpcm' };
      return null;
    }
    pos += 2 + segLen;
  }
  return null;
}
