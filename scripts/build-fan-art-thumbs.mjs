/**
 * Cloudflare(cloudflare 브랜치) 전용 - 팬아트 목록용 가벼운 썸네일을 만든다(무료, 로컬 sharp).
 *
 *  - 공개(승인)된 팬아트를 Supabase에서 읽기만 하고(DB·Storage는 바꾸지 않는다), 원본을 받아
 *    가로 THUMB_WIDTH px WebP로 줄여 public/images/fan-art-thumbs/<id>.webp 로 저장한다.
 *  - 원본의 가로·세로 크기를 src/data/fanArtThumbs.json 에 적어 둔다 - 목록이 그림을 받기 전에
 *    원본 비율대로 자리를 잡고(밀림 없음), 확대 감상이 원본 크기를 미리 알 수 있게 한다.
 *  - 확대 감상은 계속 Storage 원본을 쓴다. 이 썸네일은 목록에서만 쓴다.
 *  - 원본 색상을 바꾸지 않도록 sRGB로만 맞추고(sharp 기본), 자르거나 보정하지 않는다(비율 유지 축소만).
 *  - 썸네일이 없는 작품(이 스크립트 실행 뒤 새로 승인된 작품)은 사이트가 원본으로 대신 보여준다.
 *  - 승인이 내려간 작품의 썸네일은 지운다. 이미 있는 썸네일은 건너뛴다.
 *
 * 실행: npm run fanart:thumbs  (생성물은 저장소에 함께 커밋한다 - 빌드가 네트워크에 의존하지 않게)
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const THUMB_WIDTH = 560;
const WEBP_OPTIONS = { quality: 80, effort: 6, smartSubsample: true };
const OUT_DIR = "public/images/fan-art-thumbs";
const MANIFEST = "src/data/fanArtThumbs.json";
const BUCKET = "fan-art";

function readEnv(name) {
  if (process.env[name]) return process.env[name];
  if (!fs.existsSync(".env.local")) return "";
  const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim().replace(/^"|"$/g, "") : "";
}

const url = readEnv("NEXT_PUBLIC_SUPABASE_URL");
const key = readEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") || readEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
if (!url || !key) {
  console.error("[fanart-thumbs] Supabase 주소/공개 키를 찾지 못했습니다(.env.local).");
  process.exit(1);
}

const res = await fetch(`${url}/rest/v1/fan_arts?select=id,image_path&is_approved=eq.true`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
if (!res.ok) {
  console.error(`[fanart-thumbs] 목록 조회 실패: HTTP ${res.status}`);
  process.exit(1);
}
const arts = await res.json();

fs.mkdirSync(OUT_DIR, { recursive: true });
const previous = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : {};
const manifest = {};
let created = 0;
let totalBefore = 0;
let totalAfter = 0;

for (const art of arts) {
  const out = path.join(OUT_DIR, `${art.id}.webp`);
  if (previous[art.id] && fs.existsSync(out)) {
    manifest[art.id] = previous[art.id];
    continue;
  }
  const imageUrl = `${url}/storage/v1/object/public/${BUCKET}/${art.image_path.split("/").map(encodeURIComponent).join("/")}`;
  const imageRes = await fetch(imageUrl);
  if (!imageRes.ok) {
    console.warn(`[fanart-thumbs] 원본을 받지 못해 건너뜀(원본으로 표시됨): ${art.id} HTTP ${imageRes.status}`);
    continue;
  }
  const input = Buffer.from(await imageRes.arrayBuffer());
  const meta = await sharp(input).metadata();
  // 브라우저처럼 EXIF 회전을 반영한 크기(5~8은 가로·세로가 바뀐다).
  const rotated = (meta.orientation ?? 1) >= 5;
  const w = rotated ? meta.height : meta.width;
  const h = rotated ? meta.width : meta.height;
  const info = await sharp(input, { animated: false })
    .rotate()
    .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
    .webp(WEBP_OPTIONS)
    .toFile(out);
  manifest[art.id] = { w, h };
  created++;
  totalBefore += input.length;
  totalAfter += info.size;
}

// 승인이 내려갔거나 삭제된 작품의 썸네일 정리.
for (const file of fs.readdirSync(OUT_DIR)) {
  const id = file.replace(/\.webp$/, "");
  if (!manifest[id]) fs.rmSync(path.join(OUT_DIR, file));
}

const sorted = Object.fromEntries(Object.keys(manifest).sort().map((id) => [id, manifest[id]]));
fs.writeFileSync(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(
  `[fanart-thumbs] 승인 ${arts.length}점 / 썸네일 ${Object.keys(manifest).length}점` +
    (created ? ` (새로 ${created}점: ${(totalBefore / 1024).toFixed(0)}KB -> ${(totalAfter / 1024).toFixed(0)}KB)` : " (변경 없음)")
);
