// 배포 전 점검: Render 빌드 단계에서 실행되며, 문제가 있으면 배포를 멈춘다(종료 코드 1).
//  1) 영상 프레임 수가 manifest.json과 맞는지 (프레임을 다시 만들고 일부만 올린 경우를 잡음)
//  2) index.html이 부르는 이 사이트 안의 파일(이미지·스크립트·스타일 등)이 모두 있는지
// 사용: node homepage/scripts/check-deploy.mjs   (저장소 어디서 실행해도 됨)
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const mb = bytes => (bytes / 1e6).toFixed(1) + 'MB';
const dirSize = d => readdirSync(d).reduce((s, f) => s + statSync(join(d, f)).size, 0);

// 1) 영상 프레임
const manifest = JSON.parse(readFileSync(join(SITE, 'film', 'manifest.json'), 'utf8'));
for (const key of Object.keys(manifest.sets)) {
  const dir = join(SITE, 'film', 'frames', key);
  const files = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.webp')) : [];
  if (files.length !== manifest.count) problems.push(`영상 프레임 ${key}: ${files.length}장 (manifest는 ${manifest.count}장)`);
  else console.log(`영상 프레임 ${key}: ${files.length}장, ${mb(dirSize(dir))}`);
}

// 2) index.html이 부르는 파일
const html = readFileSync(join(SITE, 'index.html'), 'utf8');
const refs = new Set();
for (const m of html.matchAll(/\b(?:src|href|poster|data-src)="([^"]+)"/g)) refs.add(m[1]);
for (const m of html.matchAll(/\bsrcset="([^"]+)"/g)) m[1].split(',').forEach(part => refs.add(part.trim().split(/\s+/)[0]));
for (const m of html.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) refs.add(m[1]);
let checked = 0;
for (const ref of refs) {
  if (!ref || /^(?:[a-z]+:|\/\/|#|data:)/i.test(ref) || ref.includes('${')) continue;   // 외부 주소·앵커·템플릿 제외
  const path = decodeURIComponent(ref.split(/[?#]/)[0]).replace(/^\//, '');
  if (!path) continue;
  checked++;
  if (!existsSync(join(SITE, path))) problems.push(`index.html이 부르는 파일 없음: ${ref}`);
}
console.log(`index.html이 부르는 파일 ${checked}개 확인`);

if (problems.length) {
  console.error('\n배포 중단 — 고칠 것:\n' + problems.map(p => ' - ' + p).join('\n'));
  process.exit(1);
}
console.log('배포 점검 통과');
