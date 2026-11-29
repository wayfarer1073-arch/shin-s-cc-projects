// 배포할 때만(Render 빌드) 실행: index.html이 부르는 우리 쪽 .js/.css 주소 뒤에 ?v=<배포 버전>을 붙인다.
// 브라우저는 스크립트를 몇 시간~하루 보관하므로, 주소가 바뀌어야 새로 배포한 코드를 바로 받는다.
// (index.html 자체는 매번 새로 확인하므로 여기 붙인 버전이 곧바로 퍼진다.)
// 저장소의 파일은 바꾸지 않도록 로컬에서는 실행하지 말 것 — Render의 buildCommand에서만 부른다.
//
// 사용: node homepage/scripts/stamp-assets.mjs [버전]   (버전을 안 주면 RENDER_GIT_COMMIT 앞 8자리, 없으면 시각)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ver = (process.argv[2] || process.env.RENDER_GIT_COMMIT || Date.now().toString(36)).slice(0, 8);

// 1) index.html: src="…​.js" / href="…​.css" (우리 사이트 안의 상대 주소만, 이미 ?가 붙은 것은 그대로)
const htmlPath = join(root, 'index.html');
let html = readFileSync(htmlPath, 'utf8');
let n = 0;
// modulepreload는 다른 스크립트가 원래 주소로 불러오므로 그대로 둠(버전을 붙이면 미리 받은 게 헛일이 됨)
html = html.replace(/<(script|link)\b[^>]*>/g, tag => /rel="modulepreload"/.test(tag) ? tag :
  tag.replace(/\b(src|href)="((?:assets|film)\/[^"?#]+\.(?:js|css))"/, (_, attr, url) => { n++; return `${attr}="${url}?v=${ver}"`; }));
writeFileSync(htmlPath, html);

// 2) 스크립트 안에서 다른 스크립트를 부르는 곳: 영상 재생기 → film.js
const playerPath = join(root, 'film', 'player.js');
let player = readFileSync(playerPath, 'utf8');
const before = player;
player = player.replace(/from '\.\/film\.js'/g, `from './film.js?v=${ver}'`);
writeFileSync(playerPath, player);

console.log(`stamp-assets: v=${ver}, index.html 주소 ${n}개${player !== before ? ', player.js → film.js' : ''}`);
