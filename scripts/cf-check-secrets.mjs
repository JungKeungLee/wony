// cf:build 마지막 단계 - 빌드 결과(.open-next)에 비밀값이 섞여 들어가지 않았는지 검사한다.
// 1) 브라우저로 나가는 정적 파일(.open-next/assets)에 서버 전용 Secret 이름이 있으면 실패
// 2) .open-next 전체에 Supabase 비밀 키(sb_secret_…)나 service_role JWT 모양이 있으면 실패
// 3) .dev.vars / .env.local에 있는 서버 전용 값(NEXT_PUBLIC_ 이 아닌 것)이 그대로 들어 있으면 실패
// 찾은 값은 절대 출력하지 않고, 파일 경로와 항목 이름만 보여준다.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, ".open-next");
const ASSETS = join(OUT, "assets");
const SERVER_SECRET_NAMES = [
  "SUPABASE_SECRET_KEY",
  "ADMIN_KEY",
  "ADMIN_SIGNING_SECRET",
  "TURNSTILE_SECRET_KEY",
  "FULL_PREVIEW_KEY",
];
const TEXT_EXT = /\.(m?js|cjs|json|html?|css|map|txt|rsc|meta|body|xml|webmanifest)$/i;
const MAX_FILE = 30 * 1024 * 1024;

if (!existsSync(OUT)) {
  console.error("[secret-check] .open-next 가 없습니다. 빌드 후 실행하세요.");
  process.exit(1);
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (TEXT_EXT.test(name) && st.size <= MAX_FILE) yield p;
  }
}

function readEnvValues(file) {
  const path = join(ROOT, file);
  if (!existsSync(path)) return [];
  const out = [];
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || m[1].startsWith("NEXT_PUBLIC_")) continue;
    const value = m[2].replace(/^["']|["']$/g, "");
    if (value.length >= 12) out.push({ name: m[1], value });
  }
  return out;
}

const localValues = [...readEnvValues(".dev.vars"), ...readEnvValues(".env.local")];
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;
const problems = [];
let scanned = 0;

for (const file of walk(OUT)) {
  const text = readFileSync(file, "utf8");
  const rel = relative(ROOT, file);
  scanned++;

  if (file.startsWith(ASSETS)) {
    for (const name of SERVER_SECRET_NAMES) {
      if (new RegExp(`\\b${name}\\b`).test(text)) problems.push(`${rel}: 서버 전용 이름 ${name}`);
    }
  }
  if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(text)) problems.push(`${rel}: Supabase 비밀 키 모양(sb_secret_)`);
  for (const m of text.matchAll(JWT)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
      if (payload && payload.role === "service_role") problems.push(`${rel}: service_role JWT`);
    } catch {
      // JWT가 아닌 문자열
    }
  }
  for (const { name, value } of localValues) {
    if (text.includes(value)) problems.push(`${rel}: 로컬 비밀값 ${name}`);
  }
}

if (problems.length > 0) {
  console.error(`[secret-check] 실패 - 빌드 결과에 비밀값으로 보이는 내용이 있습니다 (${problems.length}건):`);
  for (const p of [...new Set(problems)]) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`[secret-check] 통과 - 텍스트 파일 ${scanned}개 검사, 로컬 비밀값 ${localValues.length}개 대조`);
