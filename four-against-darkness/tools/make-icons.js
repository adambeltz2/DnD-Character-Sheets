#!/usr/bin/env node
/**
 * Draws the app icons, with no image library and no dependencies.
 *
 *   node tools/make-icons.js
 *
 * The mark is four dots: the four adventurers of a Four Against Darkness
 * party, white on black. Pixels are sampled 4x4 so the circles stay smooth at
 * 192px as well as 512px, and both files are written into icons/ for the web
 * app manifest.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ---------------------------------------------------------------- */
/* A minimal PNG writer: RGBA, 8 bits, one IDAT                      */
/* ---------------------------------------------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let value = 0xffffffff;
  for (const byte of buffer) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bits per channel
  header[9] = 6; // truecolour with alpha

  const stride = size * 4;
  const raw = Buffer.alloc(size * (stride + 1));
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0; // no per-row filter
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------------------------------------------------------------- */
/* The mark                                                          */
/* ---------------------------------------------------------------- */

function draw(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const centre = size / 2;
  const offset = size * 0.185; // each dot sits this far from the centre
  const radius = size * 0.118;
  const dots = [
    [centre - offset, centre - offset],
    [centre + offset, centre - offset],
    [centre - offset, centre + offset],
    [centre + offset, centre + offset],
  ];
  const samples = 4;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let ink = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;
          if (dots.some(([cx, cy]) => Math.hypot(px - cx, py - cy) <= radius)) ink += 1;
        }
      }
      const coverage = ink / (samples * samples);
      const at = (y * size + x) * 4;
      pixels[at] = Math.round(255 * coverage); // white mark on black
      pixels[at + 1] = Math.round(255 * coverage);
      pixels[at + 2] = Math.round(255 * coverage);
      pixels[at + 3] = 255;
    }
  }
  return encodePng(size, pixels);
}

const output = path.join(__dirname, '..', 'icons');
fs.mkdirSync(output, { recursive: true });
for (const size of [192, 512]) {
  const file = path.join(output, `icon-${size}.png`);
  fs.writeFileSync(file, draw(size));
  console.log(`${path.relative(path.join(__dirname, '..'), file)}  ${size}x${size}`);
}
