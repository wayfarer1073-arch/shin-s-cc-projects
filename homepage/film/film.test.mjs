import assert from 'node:assert/strict';
import { frameAt, chapterAt, buildTimeline, videoProgressAt, pickSet, loadOrder, chapterStops, keyStops, nextStop, easeTrapezoid, planPlay, rateMap } from './film.js';

// frameAt: 0~1 진행도 → 정수 프레임 + 다음 프레임과 섞을 비율
assert.deepEqual(frameAt(0, 400), { index: 0, mix: 0 });
assert.deepEqual(frameAt(1, 400), { index: 399, mix: 0 });
assert.equal(frameAt(0.5, 401).index, 200);
assert.deepEqual(frameAt(-0.2, 400), { index: 0, mix: 0 });   // 위로 넘친 스크롤
assert.deepEqual(frameAt(1.3, 400), { index: 399, mix: 0 });  // 아래로 넘친 스크롤
{
  const f = frameAt(0.5, 400);                                  // 199.5 → 199 + 0.5
  assert.equal(f.index, 199);
  assert.ok(Math.abs(f.mix - 0.5) < 1e-9);
}
assert.deepEqual(frameAt(NaN, 400), { index: 0, mix: 0 });    // 잘못된 값

// chapterAt: 1부터 세는 프레임 번호 → 장 id
const ch = [{ id: 'discover', start: 1, end: 60 }, { id: 'value', start: 61, end: 108 }];
assert.equal(chapterAt(70, ch), 'value');
assert.equal(chapterAt(1, ch), 'discover');
assert.equal(chapterAt(500, ch), 'value');                    // 범위 밖은 마지막 장
assert.equal(chapterAt(0, ch), 'discover');

// buildTimeline: 프레임별 움직임 크기 → 스크롤 진행도(0~1) 대비 영상 진행도(0~1) 표.
// 움직임이 큰 구간에 스크롤을 더 배정해 빠른 장면이 천천히 지나가게 한다.
{
  const t = buildTimeline([1, 1, 1, 1]);                        // 균일 → 선형
  assert.equal(t.length, 5);
  assert.equal(t[0], 0);
  assert.equal(t[4], 1);
  assert.ok(Math.abs(t[2] - 0.5) < 1e-9);
}
{
  const t = buildTimeline([1, 4, 1]);                           // 가운데가 빠름 → 그 구간에 스크롤을 더 씀
  // 스크롤 위치 = 누적 가중치 비율, 반환 표는 '스크롤 단계별 영상 위치'
  assert.equal(t[0], 0);
  assert.equal(t[t.length - 1], 1);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] >= t[i - 1]); // 단조 증가
}

// videoProgressAt: 스크롤 진행도 → 영상 진행도
{
  const lin = buildTimeline([1, 1, 1, 1]);
  assert.ok(Math.abs(videoProgressAt(0.5, lin) - 0.5) < 1e-9);
  assert.equal(videoProgressAt(0, lin), 0);
  assert.equal(videoProgressAt(1, lin), 1);
  assert.equal(videoProgressAt(-1, lin), 0);
  const slowMid = buildTimeline([1, 4, 1]);                     // 스크롤 1/6~5/6 동안 영상 1/3~2/3
  assert.ok(Math.abs(videoProgressAt(0.5, slowMid) - 0.5) < 1e-9);
  assert.ok(Math.abs(videoProgressAt(1 / 6, slowMid) - 1 / 3) < 1e-9);
}

// pickSet: 화면에 보이는 무대 비율이 모바일 세트의 잘라낸 폭 안이면 'm', 아니면 'd'
{
  const sets = { d: { crop: 1 }, m: { crop: 0.42 } };
  assert.equal(pickSet(375, 1337, sets), 'm');    // 아이폰 세로: 28%
  assert.equal(pickSet(700, 1500, sets), 'd');    // 47% > 42% → 잘리면 안 되므로 PC 세트
  assert.equal(pickSet(1440, 1440, sets), 'd');   // PC
  assert.equal(pickSet(375, 1337, { d: { crop: 1 } }), 'd'); // 모바일 세트가 없으면 PC 세트
}

// loadOrder: 모든 프레임이 정확히 한 번씩, 앞부분은 차례대로, 그다음 8장 간격으로 전체를 먼저
{
  const o = loadOrder(874);
  assert.equal(o.length, 874);
  assert.equal(new Set(o).size, 874);
  assert.deepEqual(o.slice(0, 48), Array.from({ length: 48 }, (_, i) => i));
  assert.deepEqual(o.slice(48, 52), [48, 56, 64, 72]);
  assert.ok(o.indexOf(872) < o.indexOf(49));       // 끝부분의 8장 간격 프레임이 앞쪽 빈칸보다 먼저
  assert.deepEqual(loadOrder(5), [0, 1, 2, 3, 4]); // 짧으면 그냥 차례대로
  assert.deepEqual(loadOrder(0), []);
}

// chapterStops: 장마다 끝 프레임(0부터)에서 멈춤 + 맨 앞 0, 마지막은 count-1
{
  const chs = [{ id: 'a', start: 1, end: 205 }, { id: 'b', start: 206, end: 325 }, { id: 'c', start: 326, end: 889 }];
  assert.deepEqual(chapterStops(chs, 889), [0, 204, 324, 888]);
  assert.deepEqual(chapterStops([{ id: 'a', start: 1, end: 999 }], 10), [0, 9]);   // 범위 밖 끝은 마지막 프레임으로
}

// keyStops: 구간 영상의 이음매(전환이 끝난 깨끗한 장면) 중 장마다 첫 번째에서 멈춤 + 0 + 마지막 프레임
{
  const chs = [{ id: 'discover', start: 1, end: 205 }, { id: 'value', start: 206, end: 325 }, { id: 'daily', start: 326, end: 817 }, { id: 'city', start: 818, end: 889 }];
  assert.deepEqual(keyStops([144, 264, 624, 744, 888], chs, 889), [0, 144, 264, 624, 888]);   // 744는 daily 두 번째라 건너뜀
  assert.deepEqual(keyStops([], chs, 889), [0, 888]);
  assert.deepEqual(keyStops([144, 144, 2000], chs, 889), [0, 144, 888]);                      // 중복·범위 밖 정리
}

// nextStop: 지금 위치에서 방향(+1 아래 / -1 위)으로 다음 멈춤 지점, 없으면 null
{
  const st = [0, 204, 324, 888];
  assert.equal(nextStop(st, 0, 1), 204);
  assert.equal(nextStop(st, 204, 1), 324);      // 멈춤 지점 위에 있으면 그다음
  assert.equal(nextStop(st, 204.3, 1), 324);    // 소수점 오차는 같은 지점으로 봄
  assert.equal(nextStop(st, 250, 1), 324);      // 중간에서 시작해도 다음 지점
  assert.equal(nextStop(st, 888, 1), null);     // 끝
  assert.equal(nextStop(st, 324, -1), 204);
  assert.equal(nextStop(st, 250, -1), 204);
  assert.equal(nextStop(st, 0, -1), null);      // 처음
}

// easeTrapezoid: 천천히 출발 → 일정 속도 → 천천히 도착. 0→0, 1→1, 단조 증가, 양 끝 기울기 ≈ 0
{
  const a = 0.2, b = 0.3;
  assert.equal(easeTrapezoid(0, a, b), 0);
  assert.ok(Math.abs(easeTrapezoid(1, a, b) - 1) < 1e-9);
  let prev = -1;
  for (let t = 0; t <= 1.0001; t += 0.01) { const v = easeTrapezoid(Math.min(1, t), a, b); assert.ok(v >= prev - 1e-12); prev = v; }
  assert.ok(easeTrapezoid(0.01, a, b) < 0.002);          // 출발이 부드러움
  assert.ok(1 - easeTrapezoid(0.99, a, b) < 0.002);      // 도착이 부드러움
  assert.equal(easeTrapezoid(-1, a, b), 0); assert.equal(easeTrapezoid(2, a, b), 1);
}

// planPlay: 프레임 수·fps·배속 → 걸리는 시간(ms)과 가감속 비율. 가운데 속도는 fps×배속
{
  const p = planPlay(120, 24, 1.25);                     // 120장 = 원본 5초 → 1.25배면 일정 구간 4초 + 가감속
  assert.ok(p.ms > 4000 && p.ms < 5200, String(p.ms));
  const vmax = 1 / (1 - p.a / 2 - p.b / 2);              // 가운데 속도(전체 평균 대비)
  assert.ok(Math.abs(vmax * 120 / (p.ms / 1000) - 30) < 0.01);   // = 24 × 1.25 장/초
  const short = planPlay(10, 24, 1.25);                  // 아주 짧아도 가감속 비율은 0.5를 넘지 않음
  assert.ok(short.a + short.b <= 1 && short.a <= 0.5 && short.b <= 0.5);
  assert.equal(planPlay(0, 24, 1.25).ms, 0);
}

// rateMap: 구간마다 다른 배속 → 거리. 배속이 기준의 절반이면 거리 두 배, 구간 밖은 1:1, 왕복 변환이 맞음
{
  const m = rateMap([[100, 200, 1.1], [200, 300, 4.4]], 2.2);
  assert.equal(m.v(50), 50); assert.equal(m.v(100), 100);
  assert.equal(m.v(150), 200); assert.equal(m.v(200), 300);      // 1.1배 = 절반 속도 → 거리 2배
  assert.equal(m.v(300), 350);                                    // 4.4배 = 두 배 속도 → 거리 절반
  assert.equal(m.v(320), 370);                                    // 구간 뒤는 다시 1:1
  for (const f of [0, 99.5, 100, 137.25, 200, 250, 300, 360]) assert.ok(Math.abs(m.f(m.v(f)) - f) < 1e-9, String(f));
  const id = rateMap([], 2.2); assert.equal(id.v(42), 42); assert.equal(id.f(42), 42);
}

console.log('film.test: all passed');
