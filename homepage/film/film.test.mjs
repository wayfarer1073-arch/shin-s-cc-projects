import assert from 'node:assert/strict';
import { frameAt, chapterAt, buildTimeline, videoProgressAt, pickSet, loadOrder } from './film.js';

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

console.log('film.test: all passed');
