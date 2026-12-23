// 편지지 종이결 PNG 2장과 메인 화면 필름 그레인 PNG 1장을 만든다(외부 라이브러리 없이 node:zlib만 사용). 같은 시드로 항상 같은 그림이 나온다.
// node scripts/gen-paper-textures.mjs  ->  public/textures/paper-grain.png, paper-mottle.png
import fs from "node:fs";
import zlib from "node:zlib";

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** RGBA 8bit PNG */
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
let seed = 20261231;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// 1) 고운 결: 128px 타일, 픽셀마다 아주 옅은 갈색 점(투명도만 다름).
{
  const w = 128, h = 128, buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { const a = Math.pow(rand(), 2.2) * 34; buf[i * 4] = 107; buf[i * 4 + 1] = 84; buf[i * 4 + 2] = 51; buf[i * 4 + 3] = Math.round(a); }
  fs.writeFileSync("public/textures/paper-grain.png", png(w, h, buf));
}
// 2) 은은한 얼룩: 256px 타일, 격자 값 노이즈를 부드럽게 보간(이음매 없이 반복되게 격자를 감싼다).
{
  const w = 256, h = 256, buf = Buffer.alloc(w * h * 4);
  const layers = [[8, 0.6], [16, 0.3], [32, 0.1]];
  const grids = layers.map(([g]) => Array.from({ length: g * g }, rand));
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0;
    layers.forEach(([g, amp], li) => {
      const fx = (x / w) * g, fy = (y / h) * g, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(fx - x0), ty = smooth(fy - y0);
      const at = (gx, gy) => grids[li][((gy % g) * g) + (gx % g)];
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      v += (a + (b - a) * ty) * amp;
    });
    const i = (y * w + x) * 4; buf[i] = 140; buf[i + 1] = 110; buf[i + 2] = 64; buf[i + 3] = Math.round(Math.max(0, v - 0.35) * 44);
  }
  fs.writeFileSync("public/textures/paper-mottle.png", png(w, h, buf));
}
// 3) 필름 그레인: 160px 타일, 흰 점과 검은 점이 아주 옅게 섞인 무채색 결(메인 첫 화면 사진 위).
{
  const w = 160, h = 160, buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { const r = rand(); const light = r > 0.5; const a = Math.pow(Math.abs(r - 0.5) * 2, 1.8) * 26; const c = light ? 255 : 0; buf[i * 4] = c; buf[i * 4 + 1] = c; buf[i * 4 + 2] = c; buf[i * 4 + 3] = Math.round(a); }
  fs.writeFileSync("public/textures/film-grain.png", png(w, h, buf));
}
console.log("ok", fs.statSync("public/textures/paper-grain.png").size, fs.statSync("public/textures/paper-mottle.png").size);
