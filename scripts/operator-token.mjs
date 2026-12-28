#!/usr/bin/env node
/**
 * 운영자 전용 링크 토큰 관리 (Workers KV: OPERATOR_TOKENS). 토큰 원문은 KV에 두지 않고 SHA-256 해시만 저장한다.
 *
 *   node scripts/operator-token.mjs issue --out <파일> [--days 7] [--label 이름] [--base https://…] [--local]
 *       새 토큰을 만들고, 링크(https://…/operator#t=토큰)를 --out 파일에만 쓴다(화면·로그에는 출력하지 않음).
 *       링크는 한 번만 쓸 수 있고(처음 연 브라우저에 유효기간까지 운영자 권한), --days 뒤 만료된다.
 *   node scripts/operator-token.mjs list [--local]            발급 목록(id·이름·만료·사용·폐기, 토큰 없음)
 *   node scripts/operator-token.mjs revoke <id|all> [--local] 폐기 - 이미 교환한 브라우저의 권한도 즉시 사라진다.
 */
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const BINDING = "OPERATOR_TOKENS";
const WRANGLER = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const where = args.includes("--local") ? "--local" : "--remote";
const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const wrangler = (...a) =>
  execFileSync(process.execPath, [WRANGLER, "kv", "key", ...a, `--binding=${BINDING}`, where], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    cwd: fileURLToPath(new URL("..", import.meta.url)),
  });

function listKeys() {
  return JSON.parse(wrangler("list", "--prefix=op:")).map((k) => k.name);
}
function readRecord(key) {
  return JSON.parse(wrangler("get", key));
}
function writeRecord(key, rec) {
  const tmp = `${process.env.TEMP || "/tmp"}/op-${Date.now()}.json`;
  fs.writeFileSync(tmp, JSON.stringify(rec));
  try {
    wrangler("put", key, "--path", tmp, "--expiration", String(rec.exp + 86400));
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
const idOf = (key) => key.slice(3, 15);
const kst = (sec) => new Date(sec * 1000).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });

if (cmd === "issue") {
  const out = opt("out");
  if (!out) throw new Error("--out <파일> 이 필요합니다(링크는 파일에만 씁니다).");
  const days = Number(opt("days", "7"));
  const base = opt("base", "https://woni-fansite.wony700.workers.dev").replace(/\/$/, "");
  const token = b64url(randomBytes(32));
  const key = `op:${b64url(createHash("sha256").update(token).digest())}`;
  const exp = Math.floor(Date.now() / 1000) + Math.round(days * 86400);
  writeRecord(key, { label: opt("label", "operator"), exp, used: false, revoked: false, created: Math.floor(Date.now() / 1000) });
  fs.writeFileSync(out, `${base}/operator#t=${token}\n`, { mode: 0o600 });
  console.log(`발급: id ${idOf(key)} · 만료 ${kst(exp)} · 링크는 ${out} 에 저장(한 번만 사용 가능)`);
} else if (cmd === "list") {
  for (const key of listKeys()) {
    const r = readRecord(key);
    console.log(`${idOf(key)}  ${r.label ?? ""}  만료 ${kst(r.exp)}  ${r.used ? "사용됨" : "미사용"}  ${r.revoked ? "폐기됨" : ""}`);
  }
} else if (cmd === "revoke") {
  const target = args[1];
  if (!target) throw new Error("revoke <id|all>");
  for (const key of listKeys().filter((k) => target === "all" || idOf(k) === target)) {
    writeRecord(key, { ...readRecord(key), revoked: true });
    console.log(`폐기: ${idOf(key)}`);
  }
} else {
  console.log("사용법: issue --out <파일> [--days 7] [--label 이름] | list | revoke <id|all>  (기본 운영 KV, --local 은 로컬)");
}
