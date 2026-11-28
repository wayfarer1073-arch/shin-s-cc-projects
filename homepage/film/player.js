// 스크롤 브랜드 필름 재생기: #film 안을 스크롤하면 캔버스에 프레임을 그리고,
// 끝에 닿으면 메인화면(잠실 사진 + 마커)으로 넘겨준다.
import { frameAt, chapterAt, videoProgressAt, pickSet, loadOrder } from './film.js';

const BASE = 'film/';
const END_AT = 0.995;          // 이 진행도에 닿으면 메인화면으로 넘김
const REENTER_AT = 0.965;      // 메인화면에서 위로 스크롤하면 이 지점부터 영상으로 돌아옴
const PARALLEL = 8;            // 동시에 불러오는 프레임 수
const HEAD = 48;               // 처음부터 차례로 받는 앞부분(약 2초 분량) — 오프닝이 끝나기 전에 받아 둠

const body = document.body;
const $ = id => document.getElementById(id);
const film = $('film'), canvas = $('filmCanvas'), stage = $('stage'), scene = $('scene'), loop = $('loop');
const ctx = canvas.getContext('2d');
const caps = [...document.querySelectorAll('.film-cap')];
const bar = $('filmBar');

const params = new URLSearchParams(location.search);
const storage = (() => { try { return window.sessionStorage; } catch (e) { return null; } })();
const seen = storage && storage.getItem('filmSeen') === '1';
// ?film=0: 영상 없이 바로 지도 메인으로 (공유 링크·검사용), ?film=1: 항상 영상부터
const skipAtStart = params.get('film') === '0' || (!params.has('film') &&
  (params.has('edit') || (location.hash && location.hash !== '#top') || seen));

let manifest = null, setKey = 'd', frames = [], ready = [], active = false, raf = 0, capId = '';
let loadingStarted = false;

/* ── 불러오기 ── */
async function loadManifest() {
  if (manifest) return manifest;
  const res = await fetch(BASE + 'manifest.json', { cache: 'no-cache' });
  manifest = await res.json();
  return manifest;
}
// ?v=: 프레임을 다시 만들면 파일 이름은 같아도 새로 받도록 (서버가 프레임을 일주일 보관하게 해 둠)
function src(i) { return `${BASE}frames/${setKey}/${String(i + 1).padStart(4, '0')}.webp?v=${manifest.v || 0}`; }
function loadFrames() {
  if (loadingStarted) return; loadingStarted = true;
  const n = manifest.count;
  frames = new Array(n); ready = new Array(n).fill(false);
  const order = loadOrder(n, HEAD);
  const head = Math.min(HEAD, n);
  let next = 0, headDone = 0;
  // 앞부분(HEAD장)을 받은 정도를 오프닝 화면의 진행 막대로 알림
  const tick = i => { if (i < head) dispatchEvent(new CustomEvent('film:progress', { detail: ++headDone / head })); };
  const pump = () => {
    if (next >= n) return;
    const i = order[next++];
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => { ready[i] = true; tick(i); if (active) schedule(); pump(); };
    im.onerror = () => { tick(i); pump(); };
    im.src = src(i);
    frames[i] = im;
  };
  // 첫 프레임을 먼저, 그다음 순서대로
  pump();
  for (let k = 1; k < PARALLEL; k++) pump();
}
function nearestReady(i) {
  if (ready[i]) return i;
  for (let d = 1; d < ready.length; d++) {
    if (ready[i - d]) return i - d;
    if (ready[i + d]) return i + d;
  }
  return -1;
}

/* ── 크기: 캔버스를 메인 사진과 같은 무대(16:9, 위쪽 기준) 안에 맞춘다 ── */
function sizeCanvas() {
  const sw = stage.offsetWidth, sh = stage.offsetHeight;
  const key = pickSet(innerWidth, sw, manifest.sets);
  if (key !== setKey && !loadingStarted) setKey = key;
  const s = manifest.sets[setKey];
  canvas.width = s.w; canvas.height = s.h;
  canvas.style.width = sw * s.crop + 'px';
  canvas.style.height = sh + 'px';
}

/* ── 그리기 ── */
function progress() {
  const max = film.scrollHeight - film.clientHeight;
  return max > 0 ? film.scrollTop / max : 0;
}
function draw() {
  raf = 0;
  if (!manifest) return;
  const p = progress();
  const vp = videoProgressAt(p, manifest.stops);
  const { index, mix } = frameAt(vp, manifest.count);
  const a = nearestReady(index);
  if (a >= 0) {
    ctx.globalAlpha = 1;
    ctx.drawImage(frames[a], 0, 0, canvas.width, canvas.height);
    const b = nearestReady(index + 1);
    if (mix > 0.02 && b >= 0 && b !== a) {
      ctx.globalAlpha = mix;
      ctx.drawImage(frames[b], 0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }
  }
  const id = chapterAt(index + 1, manifest.chapters);
  if (id !== capId) { capId = id; caps.forEach(c => c.classList.toggle('on', c.dataset.ch === id)); }
  bar.style.transform = `scaleX(${p})`;
  body.classList.toggle('film-started', p > 0.01);
  if (active && p >= END_AT) finish();
}
function schedule() { if (!raf) raf = requestAnimationFrame(draw); }

/* ── 상태 전환 ── */
function startLoop() {
  if (!loop) return;
  if (!loop.src) loop.src = loop.dataset.src;
  const p = loop.play();
  const on = () => loop.classList.add('on');
  if (p && p.then) p.then(on).catch(() => {}); else on();
}
function finish() {
  if (!active) return;
  active = false;
  body.classList.remove('film-on');
  body.classList.add('film-done', 'film-reveal');
  film.inert = true;
  setTimeout(() => body.classList.remove('film-reveal'), 2600);
  try { storage && storage.setItem('filmSeen', '1'); } catch (e) {}
  startLoop();
}
async function enter(at) {
  if (active) return;
  try { await loadManifest(); }
  catch (e) {   // 영상 정보를 못 불러오면 정지 화면에 갇히지 않도록 바로 메인화면으로
    body.classList.remove('film-on'); body.classList.add('film-done'); film.inert = true; startLoop();
    return;
  }
  sizeCanvas(); loadFrames();
  active = true;
  body.classList.add('film-on');
  body.classList.remove('film-done', 'film-reveal');
  film.inert = false;
  const max = film.scrollHeight - film.clientHeight;
  film.scrollTop = Math.round(max * at);
  film.focus({ preventScroll: true });
  draw();
}

/* ── 시작 ── */
film.addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', () => { if (manifest) { sizeCanvas(); schedule(); } });
$('filmSkip').addEventListener('click', () => finish());

// 페이지 맨 위(지도 히어로)에서 위로 스크롤(휠·손가락)하면 영상으로 돌아감
const canReenter = () => !active && body.classList.contains('film-done') && window.scrollY < 4 &&
  !body.classList.contains('menu') && !params.has('edit');
scene.addEventListener('wheel', e => { if (e.deltaY < -8 && canReenter()) enter(REENTER_AT); }, { passive: true });
let ty = 0, tx = 0;
scene.addEventListener('touchstart', e => { ty = e.touches[0].clientY; tx = e.touches[0].clientX; }, { passive: true });
scene.addEventListener('touchmove', e => {
  const dy = e.touches[0].clientY - ty, dx = e.touches[0].clientX - tx;
  if (dy > 60 && Math.abs(dy) > Math.abs(dx) * 1.5 && canReenter()) enter(REENTER_AT);
}, { passive: true });

window.mhFilm = { skip: () => finish(), isActive: () => active };

if (skipAtStart) {
  body.classList.add('film-done');
  film.inert = true;
  startLoop();
} else {
  enter(0);
}
