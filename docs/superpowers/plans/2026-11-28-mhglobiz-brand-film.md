# MHGLOBIZ 스크롤 브랜드 필름 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 홈페이지 첫 화면 앞에 약 34초짜리 스크롤 연동 원테이크 영상을 붙이고, 그 마지막 프레임이 현재 메인화면(잠실 사진 + 파트너 마커)으로 이어지게 한다.

**Architecture:** Higgsfield로 키프레임(Seedream 5.5)과 구간 영상(시작·끝 프레임 지정)을 만들고, 로컬에서 12fps WebP 프레임으로 뽑아 `homepage/film/`에 둔다. `index.html`의 기존 `.stage` 안에 캔버스를 얹어 스크롤 진행도에 따라 프레임을 그리고, 끝에서 고해상도 사진과 마커로 넘긴다.

**Tech Stack:** Higgsfield MCP(seedream 5.5, seedance_2_5 / flux_3_video), Python 3.12 + Pillow + imageio-ffmpeg(스크래치패드 `libs`에 `--target` 설치), 바닐라 HTML/CSS/JS, Node(순수 함수 테스트용).

**Spec:** `docs/superpowers/specs/2026-11-28-mhglobiz-brand-film-design.md`

## Global Constraints
- 최우선: 고급스러움 — 스펙 §1 "최우선 원칙" 6개 항목이 모든 생성물의 합격 기준
- 영상 안에 글자·로고·브랜드 표기 없음 (채널명은 HTML 글자로만)
- 16:9, 1080p, 오디오 끔. 주인공은 화면 가로 정중앙 (모바일은 가운데 약 28%만 보임)
- 총 길이 약 34초, 7구간(5·4·5·5·5·4·6초), 스크롤 약 1,100vh
- 웹 재생 12fps, PC 1600px 폭 WebP(목표 합계 ≤ 22MB), 모바일 900px 폭(≤ 9MB)
- K6 = 기존 `homepage/assets/images/jamsil-hero-3840.webp` (새로 만들지 않음)
- 프롬프트는 스펙 §7 문구 그대로 사용, 공통 스타일·공통 영상 지시를 끝에 붙임
- 크레딧: 시험 약 150, 전체 약 1,400~2,000. 각 단계 끝에서 사용자 확인 후 다음 단계 비용 지출
- git 커밋은 사용자가 요청할 때만, `-c user.name="Claude" -c user.email="noreply@anthropic.com"` 사용

## Review Focus
1. 마지막 프레임 ↔ 메인 사진 어긋남: 영상 끝 프레임이 메인 사진과 미세하게 다르면 넘어가는 순간 '점프'가 보임 → Task 1·6에서 차이 수치와 넘김 크로스페이드로 검증
2. 모바일 세로 화면: 가운데 28%만 보일 때 주인공이 잘리지 않아야 함 → Task 2에서 키프레임마다 가운데 크롭 미리보기 확인
3. 빠른 스크롤/역방향 스크롤: 프레임이 아직 안 불러와졌거나 위로 되감을 때 빈 화면·깜빡임이 없어야 함 → Task 6 테스트
4. 느린 회선: 첫 장면이 보이기 전 흰 화면이 길면 안 됨 → K0 포스터를 즉시 표시, 장면 단위 순차 로딩
5. HOME 재진입·새로고침: 영상 없이 메인으로 가야 하고, 영상 도중 새로고침해도 깨지지 않아야 함 → Task 6 테스트

---

### Task 1: 시험 구간 6b (창가 → 잠실 전경) 생성과 모델 비교

**Files:**
- Create: `homepage/film/src/K5b.png`, `homepage/film/src/test-6b-seedance.mp4`, `homepage/film/src/test-6b-flux.mp4`
- Create (스크래치패드): `film_tools.py` — `last_frame(mp4) -> PIL.Image`, `diff_score(a, b) -> float`(둘 다 960px로 줄여 평균 절대 차이, 0~255)

- [ ] **Step 1:** 스크래치패드 `libs`에 `imageio-ffmpeg` 설치 (`pip install --target libs imageio-ffmpeg`), `film_tools.py` 작성
- [ ] **Step 2:** 메인 사진 아래쪽 아파트 중 구도상 자연스러운 한 동을 골라 잘라냄 → 업로드
- [ ] **Step 3:** Seedream 5.5로 K5b 후보 3장 생성 (스펙 §7 K5b 프롬프트 + 잘라낸 건물 참고). 고급 원칙 기준으로 1장 선택
- [ ] **Step 4:** 같은 프롬프트(스펙 §7 구간 6b)로 `seedance_2_5`(omni_reference, 6초, 1080p) / `flux_3_video`(6초, 1080p) 각각 생성, `start_image=K5b`, `end_image=jamsil-hero`
- [ ] **Step 5:** 두 결과의 `diff_score(last_frame(mp4), hero)` 측정. 기대: 12 이하면 크로스페이드로 숨김 가능
- [ ] **Step 6:** 두 영상과 수치를 사용자에게 보여주고 모델 결정 받기 (**사용자 확인 지점**)

### Task 2: 키프레임 K0~K5

**Files:** Create `homepage/film/src/K0.png` … `K5.png`

- [ ] **Step 1:** K0→K5 순서로 Seedream 5.5 생성(각 2~4장). K2부터는 직전 키프레임을 참고 이미지로 넣어 초콜릿·상자 디자인을 유지
- [ ] **Step 2:** 각 장의 가운데 28% 세로 띠 크롭 미리보기를 만들어 주인공이 들어오는지 확인
- [ ] **Step 3:** 7장을 한 장의 콘택트 시트로 묶어 사용자에게 보여주고 승인 받기 (**사용자 확인 지점**)

### Task 3: 구간 영상 1~6a (초안 → 확정)

**Files:** Create `homepage/film/src/seg1.mp4` … `seg6a.mp4`, `seg6b.mp4`(Task 1 결과 재사용 또는 재생성)

- [ ] **Step 1:** Task 1에서 정한 모델로 각 구간을 초안(Seedance면 `draft: true` 480p)으로 생성, 스펙 §4 길이·§7 프롬프트 사용
- [ ] **Step 2:** 각 구간의 이음매 확인: 앞 구간 마지막 프레임과 다음 구간 첫 프레임의 `diff_score` ≤ 12, 글자·로고·손 뭉개짐 없음
- [ ] **Step 3:** 초안을 이어 붙인 미리보기 1개를 사용자에게 보여주고 승인 받기 (**사용자 확인 지점**)
- [ ] **Step 4:** 승인된 초안만 1080p로 확정 생성(`draft_job_id`), Step 2 검사 반복

### Task 4: 도시 반복 영상

**Files:** Create `homepage/assets/video/jamsil-loop.mp4`, `homepage/assets/video/jamsil-loop-poster.webp`

- [ ] **Step 1:** 스펙 §7 "도시 반복 영상" 프롬프트, start=end=`jamsil-hero`, 8초 1080p
- [ ] **Step 2:** 첫 프레임 대비 매 1초 프레임의 `diff_score`를 재서 카메라가 움직였는지 확인. 기대: 도로·하늘 외 영역(건물 가장자리) 차이 ≤ 4
- [ ] **Step 3:** 흔들리면 스펙 §8 대안(정지 사진 + 도로 영역만 영상 마스크)으로 전환하고 사용자에게 알림

### Task 5: 웹용 프레임 만들기

**Files:**
- Create: `homepage/film/build_frames.py` — `build(src_dir, out_dir, fps=12, widths=(1600, 900), quality=70) -> dict`
- Create: `homepage/film/frames/1600/0001.webp …`, `homepage/film/frames/900/0001.webp …`, `homepage/film/manifest.json`

**Interfaces — Produces:** `manifest.json` = `{"fps":12,"count":N,"chapters":[{"id":"discover","start":1,"end":60}, …],"widths":[1600,900]}` (장 id: `discover, value, curate, expand, daily, city`)

- [ ] **Step 1:** 구간 순서대로 이어 12fps로 프레임 추출, 구간 경계의 중복 프레임 1장 제거
- [ ] **Step 2:** 두 폭으로 WebP 저장, manifest 작성
- [ ] **Step 3:** 확인: 프레임 수 ≈ 34×12(±12), 1600 폴더 합계 ≤ 22MB, 900 폴더 ≤ 9MB. 넘으면 quality를 5씩 낮춰 재실행

### Task 6: 스크롤 재생과 메인화면 연결

**Files:**
- Create: `homepage/film/film.js`, `homepage/film/film.test.mjs`
- Modify: `homepage/index.html` (`.stage` 안에 `<canvas id="film">`, 스크롤 영역, 장별 문구, 건너뛰기 버튼, 마커 순차 등장, 배경을 `jamsil-loop.mp4`로)

**Interfaces — Consumes:** `manifest.json` (Task 5). **Produces:** `frameAt(progress, count) -> {index, mix}` (0~1 진행도 → 정수 프레임 + 다음 프레임과 섞을 비율), `chapterAt(index, chapters) -> id`

- [ ] **Step 1: 실패하는 테스트 작성** (`node film/film.test.mjs`)
```js
assert.deepEqual(frameAt(0, 400), {index: 0, mix: 0});
assert.deepEqual(frameAt(1, 400), {index: 399, mix: 0});
assert.equal(frameAt(0.5, 401).index, 200);
assert.deepEqual(frameAt(-0.2, 400), {index: 0, mix: 0});   // 위로 넘친 스크롤
assert.deepEqual(frameAt(1.3, 400), {index: 399, mix: 0});  // 아래로 넘친 스크롤
assert.equal(chapterAt(70, [{id:'discover',start:1,end:60},{id:'value',start:61,end:108}]), 'value');
```
- [ ] **Step 2:** 실행해 실패 확인 → `film.js`에 두 함수 구현 → 통과 확인
- [ ] **Step 3:** `index.html` 연결: 캔버스는 사진과 같은 16:9 cover·위쪽 기준으로 그림. 화면 폭 ≤ 720px이면 900 폴더 사용. K0을 즉시 포스터로 표시하고 장 단위로 순차 로딩, 아직 없는 프레임은 가장 가까운 불러온 프레임으로 대체
- [ ] **Step 4:** 끝(진행도 1) 도달 → 0.4초 크로스페이드로 고해상도 사진·반복 영상 표시 → 마커 120ms 간격 순차 등장 → 기존 클릭 동작 활성화. 진행도가 다시 1 아래로 내려가면 영상 상태로 복귀
- [ ] **Step 5:** `#home` 진입·HOME 클릭·`sessionStorage.filmSeen`이 있으면 영상 없이 메인 상태로 시작. 건너뛰기 버튼은 메인 상태로 즉시 이동
- [ ] **Step 6:** 브라우저 검증 (preview `homepage-demo`): PC·375px 모바일에서 ① 첫 화면 K0 즉시 표시 ② 스크롤 처음→끝→처음 왕복 시 빈 화면 없음 ③ 끝 넘김 순간 캡처 2장(넘김 직전·직후) 비교 ④ 마커 위치가 기존 좌표와 일치 ⑤ `#home` 새로고침 시 영상 생략. 스크린샷을 사용자에게 공유

### Task 7: 마무리

- [ ] **Step 1:** 프레임·영상 용량 합계 보고, 원본(`homepage/film/src/`)은 커밋 제외 여부 사용자에게 확인
- [ ] **Step 2:** 사용자가 요청하면 커밋
