// 스크롤 브랜드 필름: 진행도 ↔ 프레임 계산 (DOM 없음, 브라우저·Node 공용)

const clamp01 = v => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** 0~1 영상 진행도 → { index: 0부터 세는 프레임, mix: 다음 프레임과 섞을 비율 0~1 } */
export function frameAt(progress, count) {
  const p = clamp01(progress);
  const pos = p * (count - 1);
  const index = Math.min(count - 1, Math.floor(pos));
  const mix = index === count - 1 ? 0 : pos - index;
  return { index, mix };
}

/** 1부터 세는 프레임 번호 → 장 id (범위 밖이면 가장 가까운 장) */
export function chapterAt(frameNo, chapters) {
  for (const c of chapters) if (frameNo <= c.end) return c.id;
  return chapters[chapters.length - 1].id;
}

/**
 * 프레임 사이 움직임 가중치(n개) → 각 프레임(n+1개)이 나타나는 스크롤 위치(0~1).
 * 움직임이 큰 구간일수록 스크롤 거리를 더 받아, 빠른 장면도 천천히 지나간다.
 */
export function buildTimeline(weights) {
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const stops = [0];
  let acc = 0;
  for (const w of weights) { acc += w; stops.push(acc / total); }
  stops[stops.length - 1] = 1;
  return stops;
}

/** 화면 폭 / 무대 폭 비율이 모바일 세트(가운데만 잘라낸 프레임) 안에 들어오면 'm', 아니면 'd' */
export function pickSet(viewW, stageW, sets) {
  if (!sets.m) return 'd';
  return viewW / stageW <= sets.m.crop ? 'm' : 'd';
}

/** 스크롤 진행도(0~1) + buildTimeline 결과 → 영상 진행도(0~1) */
export function videoProgressAt(scroll, stops) {
  const s = clamp01(scroll);
  const n = stops.length - 1;
  let lo = 0, hi = n;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (stops[mid] <= s) lo = mid; else hi = mid; }
  const span = stops[hi] - stops[lo] || 1;
  return (lo + (s - stops[lo]) / span) / n;
}

/**
 * 프레임을 불러올 순서(0부터 세는 번호, 모두 한 번씩).
 * 앞의 head장은 차례대로, 그다음 8장마다 한 장씩 영상 전체를 듬성듬성 채운 뒤 4·2·1장 간격으로 메운다.
 * 빨리 스크롤해도 가까운 장면이 늘 먼저 와 있도록.
 */
export function loadOrder(n, head = 48) {
  const seen = new Uint8Array(Math.max(0, n)), out = [];
  const add = i => { if (i < n && !seen[i]) { seen[i] = 1; out.push(i); } };
  for (let i = 0; i < Math.min(head, n); i++) add(i);
  for (const step of [8, 4, 2, 1]) for (let i = 0; i < n; i += step) add(i);
  return out;
}

/* ── 구간 자동 재생: 스크롤 한 번 → 다음 장면까지 영상이 제 속도로 재생 ── */

/** 장(chapter)마다 끝 프레임(0부터 세는 번호)에서 멈춤. 맨 앞 0과 마지막 프레임(count-1) 포함, 오름차순·중복 없음 */
export function chapterStops(chapters, count) {
  const last = Math.max(0, count - 1);
  const set = new Set([0, last]);
  for (const c of chapters) set.add(Math.min(last, Math.max(0, c.end - 1)));
  return [...set].sort((a, b) => a - b);
}

/**
 * 구간 영상의 이음매 프레임(keys: 0부터, 앞 구간의 마지막 = 다음 구간의 처음 = 전환이 끝난 깨끗한 장면)으로 멈춤 지점을 만든다.
 * 같은 장(chapter)에 이음매가 여럿이면 첫 번째만. 0과 마지막 프레임(count-1)은 항상 포함.
 * (장 끝 프레임은 다음 장면으로 넘어가는 겹침 한가운데라, 거기서 멈추면 두 장면이 겹쳐 보인다)
 */
export function keyStops(keys, chapters, count) {
  const last = Math.max(0, count - 1);
  const out = [0], used = new Set();
  for (const k of [...new Set(keys)].filter(k => k > 0 && k < last).sort((a, b) => a - b)) {
    const ch = chapterAt(k + 1, chapters);
    if (used.has(ch)) continue;
    used.add(ch); out.push(k);
  }
  out.push(last);
  return out;
}

/** 지금 위치(head, 소수 가능)에서 dir(+1 아래 / -1 위) 방향의 다음 멈춤 지점. 없으면 null. 0.5장 이내는 같은 지점으로 봄 */
export function nextStop(stops, head, dir) {
  if (dir > 0) { for (const s of stops) if (s > head + 0.5) return s; return null; }
  for (let i = stops.length - 1; i >= 0; i--) if (stops[i] < head - 0.5) return stops[i];
  return null;
}

/**
 * 진행 시간 t(0~1) → 이동 비율(0~1). 처음 a 비율 동안 서서히 빨라지고, 마지막 b 비율 동안 서서히 멈춤(속도 사다리꼴).
 * 양 끝 속도가 0이라 출발·도착이 툭 끊기지 않는다.
 */
export function easeTrapezoid(t, a, b) {
  if (!(t > 0)) return 0;
  if (t >= 1) return 1;
  const vmax = 1 / (1 - a / 2 - b / 2);
  if (t < a) return vmax * t * t / (2 * a);
  if (t <= 1 - b) return vmax * (a / 2 + (t - a));
  const u = 1 - t;
  return 1 - vmax * u * u / (2 * b);
}

/**
 * frames장을 fps × rate 속도로 재생할 때 걸리는 시간(ms)과 가감속 비율(a: 출발, b: 도착).
 * 가속 약 0.45초, 감속 약 0.7초(짧은 구간은 비율을 줄임). 가운데 구간의 속도가 정확히 fps × rate가 되게 시간을 늘린다.
 */
export function planPlay(frames, fps, rate) {
  if (!(frames > 0)) return { ms: 0, a: 0, b: 0 };
  const base = frames / (fps * rate);                       // 가감속 없이 걸리는 시간(초)
  const a = Math.min(0.4, 0.45 / base), b = Math.min(0.5, 0.7 / base);
  const scale = a + b > 0.9 ? 0.9 / (a + b) : 1;
  const A = a * scale, B = b * scale;
  const vmax = 1 / (1 - A / 2 - B / 2);
  return { ms: base * vmax * 1000, a: A, b: B };
}

/**
 * 구간마다 다른 배속. zones = [[시작 프레임, 끝 프레임, 배속], …](겹치지 않게, 순서대로). 구간 밖은 base 배속.
 * v(프레임) → 재생 거리(base 배속 기준 프레임 수), f(재생 거리) → 프레임. 배속이 base의 절반이면 그 구간은 거리가 두 배.
 */
export function rateMap(zones, base) {
  const pts = [[0, 0]];                 // (프레임, 거리) 꺾이는 점들
  let fx = 0, vx = 0;
  for (const [a, b, r] of zones) {
    if (b <= a) continue;
    if (a > fx) { vx += a - fx; fx = a; pts.push([fx, vx]); }
    vx += (b - Math.max(a, fx)) * base / r; fx = b; pts.push([fx, vx]);
  }
  const lerp = (x, i, j) => {           // 점 목록에서 i축 값 x → j축 값(끝 밖은 기울기 1로 연장)
    if (x <= pts[0][i]) return pts[0][j] + (x - pts[0][i]);
    for (let k = 1; k < pts.length; k++) {
      const [p, q] = [pts[k - 1], pts[k]];
      if (x <= q[i]) return q[i] === p[i] ? q[j] : p[j] + (x - p[i]) * (q[j] - p[j]) / (q[i] - p[i]);
    }
    const last = pts[pts.length - 1]; return last[j] + (x - last[i]);
  };
  return { v: f => lerp(f, 0, 1), f: x => lerp(x, 1, 0) };
}
