/**
 * 히든 페이지 "함께 빛난 사람들" 인물 이미지(public/images/people/*.webp) 관리.
 * 이 이미지는 공개 GitHub 저장소에 올리지 않는다(.gitignore). 배포 환경에서는 비공개 보관본으로 복구한다.
 *
 *   node scripts/people-assets.mjs check            # src/data/hiddenPeople.ts가 쓰는 이미지가 모두 있는지 확인(없으면 실패) - cf:build에서 실행
 *   node scripts/people-assets.mjs pack <파일.tar.gz>    # 현재 이미지를 보관본으로 묶기
 *   node scripts/people-assets.mjs restore <파일.tar.gz> # 보관본에서 복구
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const dir = path.join(root, "public", "images", "people");
const data = fs.readFileSync(path.join(root, "src", "data", "hiddenPeople.ts"), "utf8");
const ids = [...data.matchAll(/image: "([^"]+)"/g)].map((m) => m[1]);
const [cmd, archive] = process.argv.slice(2);
// Windows에서는 C: 경로를 그대로 다루는 시스템 tar(bsdtar)를 쓴다(Git Bash의 GNU tar는 C:를 원격 호스트로 해석).
const TAR = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";

if (cmd === "check") {
  const missing = ids.filter((id) => !fs.existsSync(path.join(dir, `${id}.webp`)));
  if (missing.length) {
    console.error(`[people-assets] 인물 이미지 ${missing.length}장 없음: ${missing.join(", ")}`);
    console.error("[people-assets] 비공개 보관본으로 복구하세요: node scripts/people-assets.mjs restore <보관본.tar.gz>");
    process.exit(1);
  }
  const hash = createHash("sha256");
  for (const id of [...ids].sort()) hash.update(fs.readFileSync(path.join(dir, `${id}.webp`)));
  console.log(`[people-assets] 통과 - 인물 이미지 ${ids.length}장 (sha256 ${hash.digest("hex").slice(0, 12)})`);
} else if ((cmd === "pack" || cmd === "restore") && archive) {
  const abs = path.resolve(archive);
  if (cmd === "pack") {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    execFileSync(TAR, ["-czf", abs, "-C", path.join(root, "public", "images"), "people"], { stdio: "inherit" });
  } else {
    fs.mkdirSync(path.join(root, "public", "images"), { recursive: true });
    execFileSync(TAR, ["-xzf", abs, "-C", path.join(root, "public", "images")], { stdio: "inherit" });
  }
  console.log(`[people-assets] ${cmd} 완료: ${abs}`);
} else {
  console.error("사용법: node scripts/people-assets.mjs check | pack <파일.tar.gz> | restore <파일.tar.gz>");
  process.exit(1);
}
