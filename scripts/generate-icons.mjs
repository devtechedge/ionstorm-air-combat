/* Generates the raster PWA icons from the same procedural emblem as
 * `src/app/icon.svg`. Pure Node (zlib + fs): no image libraries, no network.
 *
 *   node scripts/generate-icons.mjs
 */
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/* ------------------------------ PNG encoder ------------------------------ */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ------------------------------ geometry helpers ------------------------------ */

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const mixRgb = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? clamp((wx * vx + wy * vy) / len2) : 0;
  const dx = px - (ax + vx * t);
  const dy = py - (ay + vy * t);
  return Math.hypot(dx, dy);
}

/** Signed distance to a polygon: positive inside, negative outside. */
function polygonInsideDistance(px, py, pts) {
  let inside = false;
  let minEdge = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
    const d = distToSegment(px, py, xi, yi, xj, yj);
    if (d < minEdge) minEdge = d;
  }
  return inside ? minEdge : -minEdge;
}

/* --------------------------------- artwork --------------------------------- */

const CYAN = [86, 231, 255];
const CYAN_HOT = [166, 247, 255];
const AMBER = [255, 180, 92];

const WING = [
  [0, -0.6],
  [-0.66, 0.5],
  [-0.44, 0.57],
  [0, 0.15],
  [0.44, 0.57],
  [0.66, 0.5],
];
const SPEAR = [
  [0, -0.84],
  [0.1, -0.12],
  [0, 0.42],
  [-0.1, -0.12],
];
const TIP = [
  [0, -0.86],
  [0.06, -0.58],
  [0, -0.44],
  [-0.06, -0.58],
];
const ION_DOT = [
  [0, 0.48],
  [0.05, 0.56],
  [0, 0.65],
  [-0.05, 0.56],
];

/**
 * Renders the emblem at `size` px with analytic anti-aliasing.
 * Options: maskable (extra safe-zone padding, full bleed), square (no rounded
 * corners — iOS masks app icons itself), scale (emblem zoom).
 */
function renderIcon(size, { maskable = false, square = false, scale = 1 } = {}) {
  const out = Buffer.alloc(size * size * 4);
  const px = 2 / size; // one pixel in normalized units
  const emblemScale = scale * (maskable ? 0.78 : 0.92);
  const cornerR = 0.24;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;

      // --- background plate coverage ---
      let plateCov = 1;
      if (!square && !maskable) {
        const qx = Math.abs(nx) - (1 - cornerR);
        const qy = Math.abs(ny) - (1 - cornerR);
        const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - cornerR;
        plateCov = clamp(0.5 - outside / px);
      }
      if (maskable) {
        // The 512 maskable plate is drawn full bleed; the emblem stays inside the safe circle.
      }

      const radial = clamp(Math.hypot(nx, ny * 0.94) / 1.08);
      let rgb = mixRgb([16, 56, 86], [3, 8, 16], Math.pow(radial, 0.85));
      // soft top-left rim light
      const rim = clamp(1 - Math.hypot(nx + 0.55, ny + 0.65) / 1.2);
      rgb = mixRgb(rgb, [36, 108, 150], rim * 0.35);

      const ex = nx / emblemScale;
      const ey = ny / emblemScale;
      const r = Math.hypot(ex, ey);
      const pxe = px / emblemScale;

      const blend = (cov, color, alpha = 1) => {
        const a = clamp(cov) * alpha;
        if (a <= 0.003) return;
        rgb = [mix(rgb[0], color[0], a), mix(rgb[1], color[1], a), mix(rgb[2], color[2], a)];
      };

      // dial ring
      blend(clamp(0.5 + (0.013 - Math.abs(r - 0.86)) / pxe), CYAN, 0.45);

      // amber bearing arc (top-left quadrant)
      {
        const deg = ((Math.atan2(ey, ex) * 180) / Math.PI + 360) % 360;
        const center = 228;
        const half = 21;
        const delta = Math.max(-180, Math.min(180, deg - center));
        let inside;
        if (Math.abs(delta) <= half) {
          inside = 0.032 - Math.abs(r - 0.86);
        } else {
          const a = (center + Math.sign(delta) * half) * (Math.PI / 180);
          inside = 0.032 - Math.hypot(ex - Math.cos(a) * 0.86, ey - Math.sin(a) * 0.86);
        }
        blend(clamp(0.5 + inside / pxe), AMBER, 1);
      }

      // delta wings with vertical cyan gradient
      const wingCov = clamp(0.5 + polygonInsideDistance(ex, ey, WING) / pxe);
      if (wingCov > 0) {
        const t = clamp((ey + 0.62) / 1.2);
        const wingColor = t < 0.45 ? mixRgb(CYAN_HOT, [110, 232, 252], t / 0.45) : mixRgb([110, 232, 252], [38, 158, 214], (t - 0.45) / 0.55);
        blend(wingCov, wingColor, 0.97);
      }

      // centre spear
      blend(clamp(0.5 + polygonInsideDistance(ex, ey, SPEAR) / pxe), [234, 252, 255], 1);
      // amber tip
      blend(clamp(0.5 + polygonInsideDistance(ex, ey, TIP) / pxe), AMBER, 1);
      // ion core diamond
      blend(clamp(0.5 + polygonInsideDistance(ex, ey, ION_DOT) / pxe), CYAN, 0.95);

      const i = (y * size + x) * 4;
      out[i] = Math.round(clamp(rgb[0], 0, 255));
      out[i + 1] = Math.round(clamp(rgb[1], 0, 255));
      out[i + 2] = Math.round(clamp(rgb[2], 0, 255));
      out[i + 3] = Math.round(plateCov * 255);
    }
  }
  return out;
}

function writeIcon(relPath, size, opts) {
  const file = join(ROOT, relPath);
  mkdirSync(dirname(file), { recursive: true });
  const png = encodePng(size, size, renderIcon(size, opts));
  writeFileSync(file, png);
  console.log(`  ${relPath} (${size}x${size}, ${(png.length / 1024).toFixed(1)} kB)`);
}

console.log("Generating PWA icons…");
writeIcon("public/icons/icon-192.png", 192, { scale: 1 });
writeIcon("public/icons/icon-512.png", 512, { scale: 1 });
writeIcon("public/icons/maskable-512.png", 512, { maskable: true, scale: 1 });
writeIcon("src/app/apple-icon.png", 180, { square: true, scale: 1.06 });
writeIcon("public/icon-192.png", 192, { scale: 1 });
console.log("Done.");
