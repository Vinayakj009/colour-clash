// Draws the app icons (PNG) with no dependencies: a dark card tile with four ink dots (red, blue,
// yellow, green) in a 2 x 2 grid, the bottom-right one split by a white "clash" slash.
// Run it only when the icon design changes, then run scripts/build.mjs.
//
//   node scripts/icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/icons');

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const BG = hex('#F5F3EF'), TILE = hex('#1C2130'), WHITE = hex('#FFFFFF');
const RED = hex('#FF5252'), BLUE = hex('#4DA3FF'), GREEN = hex('#2FD27A'), YELLOW = hex('#FFDA1A');

// Signed distance helpers (negative inside), in a 0..1 design space.
const sdCircle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
function sdRoundRect(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2 - r, hh = (y1 - y0) / 2 - r;
  const dx = Math.abs(x - cx) - hw, dy = Math.abs(y - cy) - hh;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}
// A bar of half-length h and half-width w centred on (cx, cy), turned by angle a.
function sdBar(x, y, cx, cy, h, w, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c;
  return sdRoundRect(u, v, -h, -w, h, w, w * 0.6);
}
const union = (...fs) => (x, y) => Math.min(...fs.map((f) => f(x, y)));

// The picture: list of [sdf, colour] painted in order. `s` scales the content toward the centre.
function scene(full, s) {
  const k = (v) => 0.5 + (v - 0.5) * s;
  const layers = [];
  if (full) layers.push([() => -1, BG]);
  layers.push([(x, y) => sdRoundRect(x, y, k(0.06), k(0.06), k(0.94), k(0.94), 0.2 * s), TILE]);
  const A = k(0.32), B = k(0.68), r = 0.135 * s;
  layers.push([(x, y) => sdCircle(x, y, A, A, r), RED]);
  layers.push([(x, y) => sdCircle(x, y, B, A, r), BLUE]);
  layers.push([(x, y) => sdCircle(x, y, A, B, r), YELLOW]);
  layers.push([(x, y) => sdCircle(x, y, B, B, r), GREEN]);
  // A thin slash across the last dot, the "clash".
  layers.push([(x, y) => sdBar(x, y, B, B, r * 1.15, 0.018 * s, -Math.PI / 4), TILE]);
  return layers;
}

function render(size, layers, opaque) {
  const px = Buffer.alloc(size * size * 4);
  const N = 4; // 4 x 4 samples per pixel for smooth edges
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sj = 0; sj < N; sj++) for (let si = 0; si < N; si++) {
        const x = (i + (si + 0.5) / N) / size, y = (j + (sj + 0.5) / N) / size;
        let c = null;
        for (const [sd, col] of layers) if (sd(x, y) <= 0) c = col;
        if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
      }
      const n = N * N, o = (j * size + i) * 4;
      if (a) { px[o] = Math.round(r / (a / 255)); px[o + 1] = Math.round(g / (a / 255)); px[o + 2] = Math.round(b / (a / 255)); }
      px[o + 3] = opaque ? 255 : Math.round(a / n);
    }
  }
  return png(size, px);
}

// Minimal PNG encoder (RGBA, 8 bit).
function png(size, px) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xFFFFFFFF; for (const x of buf) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon-192.png'), render(192, scene(false, 1)));
fs.writeFileSync(path.join(out, 'icon-512.png'), render(512, scene(false, 1)));
// Maskable: full-bleed background, content inside the central safe zone.
fs.writeFileSync(path.join(out, 'icon-maskable-512.png'), render(512, scene(true, 0.78), true));
// iPhone home screen: opaque, iOS rounds the corners itself.
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), render(180, scene(true, 0.9), true));
console.log('Icons written to docs/icons/');
