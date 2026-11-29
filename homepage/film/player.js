// 브랜드 필름 재생기: 스크롤(휠·트랙패드·스와이프·키) 한 번 → 다음 장면까지 영상이 제 속도로 매끄럽게 재생되고 멈춘다.
// 위로 한 번 → 이전 장면까지 거꾸로 재생. 마지막 장면 뒤에는 메인화면(잠실 사진 + 마커)으로 넘겨준다.
import { chapterAt, pickSet, loadOrder, chapterStops, keyStops, nextStop, easeTrapezoid, planPlay } from './film.js';

const BASE = 'film/';
const RATE = 2.2;              // 재생 속도(원본 대비 배속)
const PARALLEL = 10;           // 동시에 불러오는 프레임 수
const HEAD = 48;               // 처음부터 차례로 받는 앞부분(약 2초 분량) — 오프닝이 끝나기 전에 받아 둠
const WHEEL_MIN = 24;          // 이만큼 굴려야 한 번으로 침(살짝 닿은 트랙패드는 무시)
const WHEEL_QUIET = 220;       // 휠 신호가 이만큼(ms) 끊겨야 새 동작으로 봄 — 트랙패드 관성으로 장면을 건너뛰지 않게
const SWIPE_MIN = 40;          // 휴대폰에서 이만큼(px) 밀어야 한 번으로 침
const LOOKAHEAD = 6;           // 재생 위치보다 이만큼 앞 프레임까지 받아 와 있어야 진행(덜 받았으면 잠깐 기다림)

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

let manifest = null, setKey = 'd', frames = [], ready = [], requested = [], active = false, capId = '';
let loadingStarted = false, stops = [], head = 0;
let play = null;               // 재생 중이면 { from, to, ms, a, b, clock, last }
let want = null;               // 먼저 받아야 할 프레임 구간 [시작, 끝] — 재생할 구간

/* ── 불러오기 ── */
async function loadManifest() {
  if (manifest) return manifest;
  const res = await fetch(BASE + 'manifest.json', { cache: 'no-cache' });
  manifest = await res.json();
  // 멈춤 지점: 구간 이음매(전환이 끝난 깨끗한 장면) 중 장마다 첫 번째. 옛 manifest면 장 끝에서
  stops = manifest.keys ? keyStops(manifest.keys, manifest.chapters, manifest.count) : chapterStops(manifest.chapters, manifest.count);
  return manifest;
}
// ?v=: 프레임을 다시 만들면 파일 이름은 같아도 새로 받도록 (서버가 프레임을 일주일 보관하게 해 둠)
function src(i) { return `${BASE}frames/${setKey}/${String(i + 1).padStart(4, '0')}.webp?v=${manifest.v || 0}`; }
function loadFrames() {
  if (loadingStarted) return; loadingStarted = true;
  const n = manifest.count;
  frames = new Array(n); ready = new Array(n).fill(false); requested = new Array(n).fill(false);
  const order = loadOrder(n, HEAD);
  const head0 = Math.min(HEAD, n);
  let cursor = 0, headDone = 0;
  // 앞부분(HEAD장)을 받은 정도를 오프닝 화면의 진행 막대로 알림
  const tick = i => { if (i < head0) dispatchEvent(new CustomEvent('film:progress', { detail: ++headDone / head0 })); };
  // 다음에 받을 프레임: 재생할 구간(want)에서 아직 안 받은 것 먼저, 없으면 기본 순서대로
  const pick = () => {
    if (want) {
      const [a, b] = want, step = a <= b ? 1 : -1;
      for (let i = a; step > 0 ? i <= b : i >= b; i += step) if (!requested[i]) return i;
    }
    while (cursor < n && requested[order[cursor]]) cursor++;
    return cursor < n ? order[cursor] : -1;
  };
  const pump = () => {
    const i = pick();
    if (i < 0) return;
    requested[i] = true;
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => { ready[i] = true; tick(i); if (active) kick(); pump(); };
    im.onerror = () => { ready[i] = true; tick(i); pump(); };   // 못 받은 프레임에서 재생이 멈추지 않게(가까운 프레임으로 대신 그림)
    im.src = src(i);
    frames[i] = im;
  };
  for (let k = 0; k < PARALLEL; k++) pump();
}
function nearestReady(i) {
  const ok = k => ready[k] && frames[k] && frames[k].naturalWidth;
  if (ok(i)) return i;
  for (let d = 1; d < ready.length; d++) {
    if (ok(i - d)) return i - d;
    if (ok(i + d)) return i + d;
  }
  return -1;
}
// from에서 to 방향으로 n장이 모두 받아져 있는지
function readyAhead(from, to, n) {
  const step = to >= from ? 1 : -1;
  for (let k = 0, i = Math.round(from); k <= n; k++, i += step) {
    if ((step > 0 && i > to) || (step < 0 && i < to)) break;
    if (!ready[i]) return false;
  }
  return true;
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

/* ── 그리기: head(소수 프레임 위치)의 프레임을 그리고, 다음 프레임을 소수 부분만큼 섞음 ── */
function draw() {
  if (!manifest) return;
  const last = manifest.count - 1;
  const index = Math.min(last, Math.floor(head)), mix = head - index;
  const a = nearestReady(index);
  if (a >= 0) {
    ctx.globalAlpha = 1;
    ctx.drawImage(frames[a], 0, 0, canvas.width, canvas.height);
    const b = nearestReady(Math.min(last, index + 1));
    if (mix > 0.02 && b >= 0 && b !== a) {
      ctx.globalAlpha = mix;
      ctx.drawImage(frames[b], 0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }
  }
  const id = chapterAt(index + 1, manifest.chapters);
  if (id !== capId) { capId = id; caps.forEach(c => c.classList.toggle('on', c.dataset.ch === id)); }
  bar.style.transform = `scaleX(${last ? head / last : 0})`;
  body.classList.toggle('film-started', head > 1);
}

/* ── 재생 ── */
let raf = 0;
function kick() { if (!raf) raf = requestAnimationFrame(frame); }
function frame(now) {
  raf = 0;
  if (!play) { draw(); return; }
  const dt = play.last ? Math.min(100, now - play.last) : 0;
  play.last = now;
  // 앞쪽 프레임이 아직 안 왔으면 시계를 멈추고 기다림(빠진 프레임으로 툭툭 끊기지 않게)
  if (readyAhead(head, play.to, LOOKAHEAD)) play.clock += dt;
  const t = play.ms ? Math.min(1, play.clock / play.ms) : 1;
  head = play.from + (play.to - play.from) * easeTrapezoid(t, play.a, play.b);
  draw();
  if (t >= 1) {
    head = play.to; play = null; draw();
    prefetchNext();
    if (head >= manifest.count - 1 && active) finish();   // 마지막 장면까지 다 보면 메인화면으로
    return;
  }
  kick();
}
// 멈춰 있는 동안 다음 장면까지의 프레임을 먼저 받아 둠(처음 온 사람도 다음 스크롤에서 끊기지 않게)
function prefetchNext() {
  const to = nextStop(stops, head, 1);
  want = to === null ? null : [Math.round(head), to];
}
function go(dir) {
  if (!active || play || !manifest) return;
  const to = nextStop(stops, head, dir);
  if (to === null) { if (dir > 0) finish(); return; }
  const p = planPlay(Math.abs(to - head), manifest.fps, RATE);
  play = { from: head, to, ms: p.ms, a: p.a, b: p.b, clock: 0, last: 0 };
  want = [Math.round(head), to];
  kick();
}

/* ── 입력: 한 번의 동작 = 한 구간 ── */
let wheelAcc = 0, wheelLast = 0, wheelArmed = true;
film.addEventListener('wheel', e => {
  if (!active) return;
  e.preventDefault();
  const now = performance.now();
  if (now - wheelLast > WHEEL_QUIET) { wheelArmed = true; wheelAcc = 0; }   // 잠깐 멈췄다 다시 굴림 = 새 동작
  wheelLast = now;
  if (!wheelArmed || play) return;
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) >= WHEEL_MIN) { wheelArmed = false; go(Math.sign(wheelAcc)); wheelAcc = 0; }
}, { passive: false });
let touchY = null;
film.addEventListener('touchstart', e => { touchY = e.touches[0].clientY; }, { passive: true });
film.addEventListener('touchmove', e => { if (active) e.preventDefault(); }, { passive: false });
film.addEventListener('touchend', e => {
  if (touchY === null) return;
  const dy = touchY - e.changedTouches[0].clientY; touchY = null;
  if (Math.abs(dy) >= SWIPE_MIN) go(Math.sign(dy));
}, { passive: true });
addEventListener('keydown', e => {
  if (!active || e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const down = ['ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey);
  const up = ['ArrowUp', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey);
  if (!down && !up) return;
  if (e.key === ' ' && e.target.closest && e.target.closest('button, a')) return;   // 버튼 위의 스페이스는 버튼 누르기
  e.preventDefault();
  go(down ? 1 : -1);
});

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
  active = false; play = null; want = null;
  body.classList.remove('film-on');
  body.classList.add('film-done', 'film-reveal');
  film.inert = true;
  setTimeout(() => body.classList.remove('film-reveal'), 2600);
  try { storage && storage.setItem('filmSeen', '1'); } catch (e) {}
  startLoop();
}
// at: 'start' = 처음부터 / 'end' = 마지막 장면에서 들어와 이전 장면까지 거꾸로 재생(메인화면에서 위로 올렸을 때)
async function enter(at) {
  if (active) return;
  try { await loadManifest(); }
  catch (e) {   // 영상 정보를 못 불러오면 정지 화면에 갇히지 않도록 바로 메인화면으로
    body.classList.remove('film-on'); body.classList.add('film-done'); film.inert = true; startLoop();
    return;
  }
  head = at === 'end' ? manifest.count - 1 : 0;
  if (at !== 'end') prefetchNext();   // 첫 장면 구간부터 차례로 받기 시작
  sizeCanvas(); loadFrames();
  active = true; play = null;
  body.classList.add('film-on');
  body.classList.remove('film-done', 'film-reveal');
  film.inert = false;
  wheelArmed = false; wheelLast = performance.now();   // 들어오게 만든 그 휠 동작이 바로 다음 장면으로 넘기지 않게
  film.focus({ preventScroll: true });
  draw();
  if (at === 'end') go(-1);
}

/* ── 시작 ── */
film.style.overflow = 'hidden';   // 스크롤 대신 위 입력으로만 진행
addEventListener('resize', () => { if (manifest) { sizeCanvas(); kick(); } });
$('filmSkip').addEventListener('click', () => finish());

// 페이지 맨 위(지도 히어로)에서 위로 스크롤(휠·손가락)하면 영상으로 돌아감
const canReenter = () => !active && body.classList.contains('film-done') && window.scrollY < 4 &&
  !body.classList.contains('menu') && !params.has('edit');
scene.addEventListener('wheel', e => { if (e.deltaY < -8 && canReenter()) enter('end'); }, { passive: true });
let ty = 0, tx = 0;
scene.addEventListener('touchstart', e => { ty = e.touches[0].clientY; tx = e.touches[0].clientX; }, { passive: true });
scene.addEventListener('touchmove', e => {
  const dy = e.touches[0].clientY - ty, dx = e.touches[0].clientX - tx;
  if (dy > 60 && Math.abs(dy) > Math.abs(dx) * 1.5 && canReenter()) enter('end');
}, { passive: true });

window.mhFilm = { skip: () => finish(), isActive: () => active };

if (skipAtStart) {
  body.classList.add('film-done');
  film.inert = true;
  startLoop();
} else {
  enter('start');
}
