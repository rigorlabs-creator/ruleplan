/**
 * Deterministic 1200x630 OpenGraph PNG generator for RulePlan.
 * Uses only Node built-in zlib + fs (zero external binary/native dependencies).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const WIDTH = 1200;
const HEIGHT = 630;

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

const pixels = Buffer.alloc(WIDTH * HEIGHT * 4);

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
  const idx = (y * WIDTH + x) * 4;
  if (a === 255) {
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    pixels[idx + 3] = 255;
  } else {
    const alpha = a / 255;
    pixels[idx] = Math.round(r * alpha + pixels[idx] * (1 - alpha));
    pixels[idx + 1] = Math.round(g * alpha + pixels[idx + 1] * (1 - alpha));
    pixels[idx + 2] = Math.round(b * alpha + pixels[idx + 2] * (1 - alpha));
    pixels[idx + 3] = 255;
  }
}

function fillRect(x, y, w, h, r, g, b, a = 255) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(WIDTH, Math.ceil(x + w));
  const y1 = Math.min(HEIGHT, Math.ceil(y + h));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      setPixel(px, py, r, g, b, a);
    }
  }
}

function strokeRect(x, y, w, h, t, r, g, b, a = 255) {
  fillRect(x, y, w, t, r, g, b, a);
  fillRect(x, y + h - t, w, t, r, g, b, a);
  fillRect(x, y, t, h, r, g, b, a);
  fillRect(x + w - t, y, t, h, r, g, b, a);
}

function fillCircle(cx, cy, radius, r, g, b, a = 255) {
  const r2 = radius * radius;
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        setPixel(x, y, r, g, b, a);
      }
    }
  }
}

fillRect(0, 0, WIDTH, HEIGHT, 241, 245, 249);
for (let y = 24; y < HEIGHT; y += 24) {
  for (let x = 24; x < WIDTH; x += 24) {
    fillRect(x, y, 2, 2, 203, 213, 225, 140);
  }
}
fillRect(0, 0, WIDTH, 8, 29, 78, 216);
fillRect(56, 48, 1088, 534, 255, 255, 255);
strokeRect(56, 48, 1088, 534, 2, 226, 232, 240);

const bx = 96;
const by = 96;
const bw = 580;
const bh = 380;
fillRect(bx, by, bw, bh, 248, 250, 252);
strokeRect(bx, by, bw, bh, 2, 203, 213, 225);

fillRect(bx + 24, by + 24, 240, 180, 29, 78, 216, 44);
strokeRect(bx + 24, by + 24, 240, 180, 3, 29, 78, 216);
fillRect(bx + 264, by + 24, 150, 180, 29, 78, 216, 44);
strokeRect(bx + 264, by + 24, 150, 180, 3, 29, 78, 216);
fillRect(bx + 294, by + 88, 90, 48, 254, 242, 242, 230);
strokeRect(bx + 294, by + 88, 90, 48, 2, 190, 18, 60);
strokeRect(bx + 414, by + 24, 142, 324, 2, 71, 85, 105);
fillRect(bx + 24, by + 204, 390, 45, 29, 78, 216, 44);
strokeRect(bx + 24, by + 204, 390, 45, 2, 29, 78, 216);
strokeRect(bx + 24, by + 249, 240, 99, 2, 71, 85, 105);
strokeRect(bx + 264, by + 249, 150, 99, 2, 71, 85, 105);
fillRect(bx + 24, by + 24, 240, 4, 13, 148, 136);
fillRect(bx + 24, by + 24, 4, 180, 13, 148, 136);

const pins = [
  [bx + 84, by + 74],
  [bx + 204, by + 74],
  [bx + 84, by + 154],
  [bx + 204, by + 154],
  [bx + 314, by + 56],
  [bx + 364, by + 168],
  [bx + 104, by + 298],
  [bx + 184, by + 298],
];
for (const [px, py] of pins) {
  fillCircle(px, py, 11, 255, 255, 255);
  fillCircle(px, py, 8, 217, 119, 6);
}
for (let i = 0; i < 4; i++) {
  const sx = bx + 24 + i * 64;
  if (i % 2 === 0) fillRect(sx, by + 356, 64, 10, 15, 23, 42);
  else {
    fillRect(sx, by + 356, 64, 10, 255, 255, 255);
    strokeRect(sx, by + 356, 64, 10, 1, 15, 23, 42);
  }
}

const rx = 716;
const ry = 96;
fillRect(rx, ry, 388, 380, 255, 255, 255);
strokeRect(rx, ry, 388, 380, 2, 226, 232, 240);
strokeRect(rx + 28, ry + 28, 44, 44, 4, 29, 78, 216);
fillRect(rx + 38, ry + 38, 4, 24, 29, 78, 216);
fillRect(rx + 38, ry + 58, 24, 4, 29, 78, 216);
fillRect(rx + 42, ry + 47, 8, 3, 29, 78, 216);
fillRect(rx + 49, ry + 50, 3, 8, 29, 78, 216);
fillRect(rx + 88, ry + 34, 190, 16, 15, 23, 42);
fillRect(rx + 88, ry + 58, 250, 9, 100, 116, 139);

for (let row = 0; row < 2; row++) {
  for (let col = 0; col < 2; col++) {
    const kx = rx + 28 + col * 172;
    const ky = ry + 100 + row * 76;
    fillRect(kx, ky, 160, 64, 248, 250, 252);
    strokeRect(kx, ky, 160, 64, 1, 226, 232, 240);
    fillRect(kx + 12, ky + 14, 68, 7, 100, 116, 139);
    const ac = row === 1 && col === 1 ? [29, 78, 216] : [15, 23, 42];
    fillRect(kx + 12, ky + 32, 104, 16, ac[0], ac[1], ac[2]);
  }
}

const layerColors = [
  [29, 78, 216],
  [13, 148, 136],
  [217, 119, 6],
];
for (let i = 0; i < 3; i++) {
  const ly = ry + 260 + i * 34;
  fillRect(rx + 28, ly, 332, 26, 248, 250, 252);
  strokeRect(rx + 28, ly, 332, 26, 1, 226, 232, 240);
  fillCircle(rx + 42, ly + 13, 5, layerColors[i][0], layerColors[i][1], layerColors[i][2]);
  fillRect(rx + 56, ly + 9, 120, 8, 15, 23, 42);
  fillRect(rx + 278, ly + 9, 68, 8, 71, 85, 105);
}

fillRect(96, 504, 1008, 44, 248, 250, 252);
strokeRect(96, 504, 1008, 44, 1, 226, 232, 240);
fillRect(116, 520, 260, 12, 29, 78, 216);
fillRect(400, 522, 420, 8, 71, 85, 105);
fillRect(920, 514, 164, 24, 21, 128, 61);

const png = encodePng(WIDTH, HEIGHT, pixels);
const outPath = path.resolve("public/og-image.png");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, png);
console.log(`Generated ${outPath} (${png.length} bytes, ${WIDTH}x${HEIGHT})`);
