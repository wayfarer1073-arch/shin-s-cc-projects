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
