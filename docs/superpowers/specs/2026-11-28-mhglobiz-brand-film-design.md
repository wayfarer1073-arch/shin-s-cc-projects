# MHGLOBIZ 스크롤 브랜드 필름 — 기획안

작성일 2026-11-28 · 대상 `homepage/index.html` 첫 화면 앞에 붙는 스크롤 연동 원테이크 영상

---

## 1. 의도

홈페이지 방문자가 **스크롤을 내리는 행위만으로** 엠에이치 글로비즈가 하는 일을 체험하게 한다.
좋은 식품을 **발견**하고 → **가치를 더해** → **시즌·채널에 맞게 기획**하고 → **온·오프라인 유통망으로 확장**해 → **누군가의 식탁**에 닿고 → 그 식탁들이 모여 **도시와 시장의 흐름**이 되는 하나의 여정.

**단 하나의 필수 조건:** 영상의 마지막 프레임이 현재 메인화면(잠실 항공 사진 + 파트너 마커)과 **같은 그림**이어서, 영상이 끝나는 순간 그대로 메인화면이 된다.

### 목표
- 클립을 이어 붙인 느낌이 아닌, 카메라가 한 번도 끊기지 않는 원테이크
- 세련되고 현대적이되, 식품의 따뜻함과 실제 질감이 살아 있는 브랜드 필름 톤
- 설명 문구가 없어도 "식품을 찾아 기획하고 유통하는 회사"로 읽힐 것
- B2B 현장(바이어 테이블, 물류센터, 납품)이 로고 없이도 분명히 보일 것

### 최우선 원칙: 고급스러움 (사용자 요청)
다른 모든 판단보다 앞선다. 이후 메인 페이지도 같은 방향(모던·고급)으로 다듬을 예정이므로 영상이 그 기준이 된다.
- **절제:** 한 화면에 하나의 주인공. 소품 수를 줄이고 여백을 넓게. 정리되지 않은 '많음'은 싸 보인다.
- **느린 카메라:** 빠른 줌·휙 지나가는 움직임 금지. 무게감 있는 일정한 속도로, 멈출 때는 천천히.
- **재질:** 오크 원목, 리넨, 무광 세라믹, 크림색 두꺼운 종이, 헤어라인 금속처럼 손에 잡히는 고급 재질. 플라스틱·광택 과잉 금지.
- **빛:** 한쪽에서 들어오는 자연광, 깊은 그림자. 평평하게 다 밝은 조명은 금지.
- **색:** 딥 네이비 · 웜 크림 · 앰버를 축으로, 채도는 낮게. 노을 장면만 메인 사진의 분홍·보라 하늘로 연다.
- **글자:** 영상 위 문구는 작고 얇게, 오래 머물지 않게. 서체·크기는 이후 페이지 리뉴얼 때 함께 정한다.

### 하지 않는 것 (Non-goals)
- 실제 회사 상품·패키지 재현 (주인공은 브랜드 없는 상징적 식품 — 사용자 결정)
- 영상 안의 실제 유통사 로고·간판 (AI 재현 불가 + 상표 문제 — 사용자 결정. 채널명은 HTML 글자로만)
- 내레이션·음성

### 실패로 보는 것 (Anti-goals)
- 전형적인 기업 홍보 영상(스톡 영상 몽타주, 악수하는 사람들, 그래프)
- 인위적인 AI 영상 티(번들거리는 피부, 녹아내리는 손, 의미 없는 모핑)
- 마지막 장면과 메인화면 사이에 눈에 띄는 '점프'

---

## 2. 길이 — 보편적인 스크롤 영상 기준으로 조정

| 참고 | 내용 |
|---|---|
| 애플 제품 페이지(AirPods Pro 등) | 한 시퀀스가 약 150프레임 안팎, 실제 재생 시간으로 3~6초를 화면 3~5개 높이의 스크롤에 매핑 |
| 스크롤 스크럽 영상 제작 가이드(Maglr) | 60초 이하, 50MB 이하, 1920×1080 이하 권장 |
| 개발 실무 | `<video>` 탐색은 끊김이 생겨 캔버스 + 이미지 시퀀스 방식을 선호 |

→ 스크롤 영상은 '보는' 영상보다 훨씬 짧아야 한다. 방문자가 1분 넘게 스크롤하면 지친다.

**결정 (내 판단):**
- **총 영상 길이 약 34초**, 7개 구간 (4~6초씩)
- **스크롤 길이 약 1,100vh** (화면 높이 11개 분량, 장면당 화면 1.5~2개) + 마지막 도시 장면 정지 구간
- 방문자 체감 시간 **25~40초**
- 웹 재생은 **초당 12프레임 이미지 시퀀스(약 410장)** 를 캔버스에 그리고, 프레임 사이는 부드럽게 섞어 끊김을 숨김
- 용량 목표: PC(1600px 폭 WebP) 약 22MB · 모바일(900px 폭) 약 9MB, 장면 단위로 순서대로 불러옴

---

## 3. 만드는 방법 (Approaches)

| | 방식 | 장점 | 단점 |
|---|---|---|---|
| **A (선택)** | 장면별 기준 사진(키프레임)을 먼저 만들고, 그 사이를 "이 사진에서 저 사진까지" 영상으로 구간별 생성 | 구간별로 다시 만들 수 있음 · 장면 전환을 의도대로 설계 · 마지막 프레임을 메인 사진으로 고정 가능 | 가장 비쌈 |
| B | FLUX 3 Video로 시작·끝·중간 그림 최대 10장을 주고 20초씩 한 번에 생성 | 진짜 원테이크에 가장 가깝고 저렴 | 일부만 고칠 수 없음 · 장면당 시간이 짧음 |
| C | 영상 없이 고화질 사진 여러 겹 + 스크롤 효과 | 가장 선명·저렴 | 변형·연결되는 '여정'이 아니라 슬라이드처럼 보임 |

A를 고른 이유: 이 영상의 핵심은 **장면과 장면 사이의 연결**이고, 그 연결을 구간마다 따로 설계·재생성할 수 있는 건 A뿐이다. 마지막 구간의 끝 프레임을 메인 사진으로 못 박을 수 있다.

### 원테이크를 만드는 원리
1. **키프레임 K0~K6**을 Seedream 5.5로 만든다 (16:9). K6은 새로 만들지 않고 **현재 메인 사진 `jamsil-hero` 그대로** 쓴다.
2. 각 구간은 영상 모델에 `start_image = Kn`, `end_image = Kn+1`을 주고 생성한다. 이음매가 같은 사진이라 끊김이 없다.
3. 모든 전환은 **모양의 운율(shape rhyme)** 로 설계한다. 앞 장면의 끝과 뒤 장면의 시작이 같은 위치에 같은 모양(가운데 물체, 격자, 빛의 사각형)을 갖게 해 모델이 자연스럽게 이어 붙이도록 한다.
4. 카메라는 영상 전체에서 거의 **수직 축(위로 올라가거나 내려가는 움직임)** 을 따른다. 매크로 → 테이블 → 창고 → 도시로 갈수록 점점 높이 올라가는 하나의 상승 운동이 영상 전체의 뼈대.
5. 시간대는 **새벽 → 아침 → 낮 → 오후 → 노을 → 해 질 녘**으로 흐른다. 마지막이 메인 사진의 노을 진 잠실이 되도록.

---

## 4. 장면 구성 (7구간 · 약 34초)

화면 글자는 영상 위에 HTML로 얹는 짧은 한 줄. 없어도 이해되도록 설계하되, 있으면 더 분명해진다. (문구는 내 제안 — 수정 가능)

| # | 장(章) | 구간 | 길이 | 카메라·전환 | 화면 글자 |
|---|---|---|---|---|---|
| 1 | 발견 | K0 → K1 | 5초 | 새벽빛의 '사막 언덕'인 줄 알았던 것이 초콜릿 한 조각의 표면이었음이 드러남. 위로 올라가며 세계 각국 샘플이 놓인 바이어 테이블 전체가 보임 | 세계 곳곳에서, 아직 알려지지 않은 맛을 찾습니다. |
| 2 | 가치 | K1 → K2 | 4초 | 가운데 초콜릿을 향해 내려감. 주변 샘플이 밀려나고 나무 테이블이 디자인 작업대로 바뀌며, 초콜릿 아래로 평평한 패키지 전개도가 펼쳐짐 | 찾아낸 맛에, 새로운 가치를 입힙니다. |
| 3 | 기획 | K2 → K3 | 5초 | 전개도가 스스로 접혀 상자가 됨. 카메라가 올라가면서 같은 상자들이 나타나 사계절 선물세트 격자(촬영 세트)로 정렬됨 | 계절과 날에 맞춰, 다시 구성합니다. |
| 4 | 확장 (B2B) | K3 → K4 | 5초 | **스케일 전환** — 계속 올라가면 선물세트 격자가 물류센터 바닥의 팔레트 격자로 바뀜. 지게차·컨베이어가 움직이고, 한쪽은 대형마트행 팔레트, 다른 쪽은 온라인 택배 분류 라인 | 마트의 매대부터 새벽 문 앞까지. *(작게: 컬리 · 쿠팡 로켓배송 · 롯데마트 · 롯데맥스 · 홈플러스 · 카카오 선물하기)* |
| 5 | 일상 | K4 → K5 | 5초 | 카메라가 열린 도크 문의 눈부신 오후 햇빛 속으로 날아들어감 → 빛이 하얗게 번졌다가, 해 질 녘 아파트 창가 식탁의 따뜻한 빛으로 풀림. 그 상자가 열린 채 식탁 위에 | 그리고 누군가의 식탁에 닿습니다. |
| 6a | 도시 | K5 → K5b | 4초 | 식탁에서 뒤로 물러나 창유리를 통과해 건물 밖으로. 유리에 노을과 롯데월드타워가 비침 | — |
| 6b | 도시 | K5b → **K6 (메인 사진)** | 6초 | 계속 뒤로·위로 멀어지며, 그 아파트가 메인 사진 앞쪽의 불 켜진 아파트 중 하나가 됨. 잠실 전경이 펼쳐지고 **메인 사진 구도에 정확히 멈춤** | 대한민국 유통의 중심에서 비상하다. |

**하나의 식탁이 수만 개의 불 켜진 창 중 하나였음이 드러나는 것**이 영상의 결론이자, 메인화면으로 넘어가는 다리.

---

## 5. 메인화면과의 연결 (웹 구현)

1. 페이지에 들어오면 **K0(첫 프레임)** 이 정지 화면으로 보이고, 스크롤하면 영상이 진행된다.
2. 영상 캔버스는 메인 사진과 **같은 무대(16:9, 화면을 꽉 채우고 위쪽 기준)** 안에 그린다. 그래서 마지막 프레임과 메인 사진이 PC·모바일 모두에서 같은 자리에 겹친다.
3. 마지막 프레임에 도달하면 0.4초 동안 고해상도 메인 사진(3840px)으로 겹쳐 넘김 — 영상(1080p)과 해상도 차이를 숨김.
4. 이어서 **+ 마커가 파트너사 위치에 하나씩 순서대로 떠오름**. 영상 4장에서 글자로 지나간 채널들이 지도 위의 핀으로 '착지'하는 연출.
5. 메인 배경은 정지 사진 대신 **'살아 있는 도시' 반복 영상**(고정 카메라, 차량 불빛·창문·대기만 움직임)으로 교체. 카메라가 고정이라 마커 위치가 어긋나지 않는다. 반복 영상이 미세하게 흔들리면 정지 사진 + 도로 부분만 움직이는 방식으로 대체.
6. 메뉴의 HOME을 누르거나 재방문하면 영상 없이 바로 메인화면으로. 영상 중에는 오른쪽 아래 **건너뛰기** 버튼.

### 모바일 주의
모바일은 지금처럼 16:9 무대의 가운데 약 28%만 보인다. 그래서 **모든 키프레임의 주인공 물체·핵심 동작을 화면 정중앙 세로 띠 안에** 둔다 (프롬프트에 명시). 마지막 장면의 가운데는 롯데월드타워라 현재 모바일 첫 화면과 그대로 맞는다.

---

## 6. 제작 순서와 예상 비용 (Higgsfield 크레딧)

| 단계 | 내용 | 예상 크레딧 |
|---|---|---|
| ① 시험 | 가장 어려운 6b(창가 → 잠실 전경)를 Seedance 2.5와 FLUX 3로 각각 생성해 비교, 모델 결정 | 약 150 |
| ② 키프레임 | K0~K5b 7장 × 후보 2~4장 (Seedream 5.5) | 소량 |
| ③ 구간 영상 | 7구간 34초. 480p 초안으로 먼저 확인 후 통과한 것만 1080p로 확정 | 약 1,100~1,700 |
| ④ 도시 반복 영상 | 메인 사진 시작=끝, 고정 카메라 8초 | 약 130 |
| ⑤ 웹 작업 | 프레임 추출·압축, 캔버스 스크롤 재생, 메인화면 연결 | — |

참고 견적: Seedance 2.5 1080p 8초 = 128크레딧 / FLUX 3 Video 1080p 20초 = 160크레딧.

---

## 7. 생성 프롬프트

### 공통 스타일 (모든 키프레임 프롬프트 끝에 붙임)
```
Quiet-luxury cinematic brand-film still, editorial and restrained, generous negative space,
one clear hero subject, shot on ARRI Alexa 35 with vintage Cooke S4 primes,
single-source natural side light with deep soft shadows, gentle halation, fine 35mm film grain,
low-saturation palette of deep navy, warm cream and amber, premium tactile materials
(oak, linen, matte ceramic, heavy cream paper, brushed metal), real-world textures,
16:9. The main subject sits in the exact horizontal center of the frame.
No text, no letters, no logos, no brand marks, no watermarks, no faces in focus.
```

### 공통 영상 지시 (모든 구간 프롬프트 끝에 붙임)
```
One continuous camera move, no cuts, no scene change, no fades.
Slow, steady, weighty motion like a high-end motion-control rig, gentle ease-in and long ease-out;
never fast, never shaky.
Keep textures realistic; no morphing faces, no melting hands, no text or logos appearing.
Silent.
```
모델 설정: 16:9 · 1080p · 오디오 끔 · Seedance 2.5는 `mode: omni_reference`

---

### K0 — 새벽의 사막 (초콜릿 표면 매크로)
```
Extreme macro photograph of the surface of a piece of dark chocolate dusted with cocoa powder
and a few flakes of sea salt, so close that it reads as a vast landscape of soft dunes at dawn.
Low raking golden sunrise light from the left skims the ridges and leaves long soft shadows,
a faint morning haze in the distance, the brightest ridge runs through the center of the frame,
horizon at the upper third, extremely shallow depth of field.
```

### K1 — 바이어 테이블 (위에서 내려다봄)
```
Top-down view of a long oak sourcing table in a quiet buyer's tasting room, early morning.
About a dozen carefully spaced, unbranded food samples from around the world, arranged with
generous empty wood between them: a chocolate bar in plain kraft paper, small glass jars of honey
and jam, biscuits on parchment, dried fruit, hard candies in a matte ceramic dish, two cards with
illegible handwritten tasting notes, a cup of black coffee, the corner of a folded world map. In the exact center, a single square of dark chocolate on a small white
porcelain plate catches a soft beam of window light; everything else falls slightly darker.
```

**구간 1 (K0 → K1, 5초)**
```
The camera pulls back and rises straight up from the macro "dune" surface, revealing that the landscape
was the surface of a single square of dark chocolate. It keeps rising until the whole sourcing table
is seen from directly above. The chocolate stays locked in the exact center of the frame the entire
time. Dawn light slowly warms into morning light.
```

### K2 — 디자인 작업대
```
Top-down view of a designer's worktable in a bright minimalist studio, soft diffused north light.
In the exact center, the same square of dark chocolate rests on a flat, unfolded die-cut paper
packaging template printed with an elegant abstract pattern in deep navy and warm cream.
Around it: color swatch chips without numbers, paper stock samples in kraft, cream and navy,
a steel ruler, a bone folder, pencil sketches of box shapes, two finished prototype boxes.
```

**구간 2 (K1 → K2, 4초)**
```
The camera descends straight down toward the chocolate in the center. As it approaches,
the surrounding samples glide out of frame and the oak surface turns into a pale designer's worktable,
while a flat paper packaging template unfolds beneath the chocolate like a blooming flower.
Top-down the whole time; the chocolate never leaves the center.
```

### K3 — 사계절 선물세트 촬영 세트
```
Top-down view of a product photo-shoot set: a precise 4 by 3 grid of gift sets, each built around the
same navy-and-cream box, each styled for a different month of the Korean year — cherry blossoms and
spring greens top left, summer citrus and linen, autumn persimmons and silk bojagi wrapping cloth,
winter pine sprigs and red ribbon bottom right. The box in the exact center is the hero, slightly
brighter. Edge of a large softbox and a light stand creeping into the frame corner, clean shadows.
```

**구간 3 (K2 → K3, 5초)**
```
The flat paper template folds itself up around the chocolate into a finished box with crisp,
satisfying paper creases. The camera rises straight up; as it rises, identical boxes appear around
it and are styled with seasonal props, settling into a 4 by 3 grid of gift sets on a photo-shoot set.
The finished box stays in the exact center.
```

### K4 — 물류센터 (B2B)
```
Top-down aerial view inside a vast modern food distribution center. A perfect grid of pallets
stacked with identical plain navy-and-cream cartons wrapped in stretch film, yellow floor lane
markings on polished concrete. The left half: full pallets staged for hypermarket delivery,
a forklift and a reach truck. The right half: a high-speed parcel sorter with conveyor belts carrying
small individual parcels for online orders. A few workers in high-visibility vests, small in frame,
no faces. Along the top edge, a row of open loading dock doors with box trucks backed in; warm
afternoon sun pours through the doors and casts long bright rectangles on the floor.
No signage, no text on cartons or trucks.
```

**구간 4 (K3 → K4, 5초)**
```
Scale transition: the camera keeps rising straight up. The 4 by 3 grid of gift sets resolves
into a grid of pallets as the studio floor becomes the concrete floor of a huge distribution center
seen from high above. Forklifts begin to move, conveyors start running, parcels stream along the sorter.
The grid stays aligned to the frame the whole time.
```

### K5 — 해 질 녘 식탁
```
A warm home dining table beside a large floor-to-ceiling window in a high-rise apartment at dusk.
On the table: the same navy-and-cream box, opened, chocolates inside, two cups of tea, a small plate
of fruit. A hand reaches in softly out of focus; family members are only blurred silhouettes.
Warm pendant light above the table. Through the window, the pink-violet sky of a Seoul sunset
and distant city lights. The open box sits in the exact center.
```

**구간 5 (K4 → K5, 5초)**
```
The camera glides forward and tilts up toward one bright open loading dock door, flying through it
into overexposed golden afternoon light. The light blooms almost to white, then softens and resolves
into the warm glow of a home window at dusk, revealing the opened box on a family dining table.
```

### K5b — 창밖에서 본 그 집
제작 시 메인 사진 앞쪽(아래쪽)의 아파트 중 하나를 골라 그 부분을 잘라 참고 이미지로 넣어, 건물 모양이 메인 사진과 일치하게 만든다.
```
Exterior view at dusk, floating just outside the floor-to-ceiling window of a high-rise apartment
in Jamsil, Seoul (match the building in the reference image). Inside, the warm-lit dining table with
the opened box and blurred family silhouettes. The glass reflects the pink-violet sunset sky and the
distant Lotte World Tower. Neighboring windows glow warm, a few still dark.
```

**구간 6a (K5 → K5b, 4초)**
```
The camera dollies straight backward away from the dining table, passes cleanly through the window
glass and continues outside into the dusk air, now seeing the warm room from the outside with the
sunset and the distant tower reflected on the glass.
```

### K6 — 메인 사진 (기존 `jamsil-hero`, 새로 만들지 않음)

**구간 6b (K5b → K6, 6초)**
```
The camera pulls back and rises in one long, smooth motion, accelerating gently and then decelerating
to a complete stop. The apartment shrinks until it becomes one of the many lit apartment towers in the
lower foreground, while the whole district of Jamsil unfolds: Lotte World Tower, the lake, the river,
streams of car headlights and taillights. The move ends exactly on the final frame and holds still.
```

### 도시 반복 영상 (메인 배경용, start = end = `jamsil-hero`, 8초)
```
Locked-off camera, absolutely no camera movement, no zoom, no parallax.
Only the city is alive: continuous streams of car headlights and taillights flow along the roads,
a few apartment windows switch on, the aviation lights at the top of the tower blink slowly,
thin haze drifts across the lake, clouds drift very slowly in the sunset sky.
The first and last frames are identical so the clip loops seamlessly.
```

---

## 8. 나머지 판단 (제작자에게 맡김 / 내 판단으로 정함)
- 화면 글자 문구와 등장 타이밍 — 위 제안 기준, 제작 중 조정
- 구간별 프레임 트리밍(이음매 앞뒤 몇 프레임 정리), 속도 곡선
- K5b에 쓸 아파트 선택 (메인 사진 앞쪽에서 구도상 가장 자연스러운 것)
- 반복 영상이 흔들리면 '정지 사진 + 도로만 움직임' 방식으로 대체
- 음악·효과음 없음 (스크롤 영상은 무음이 일반적, 원하면 나중에 추가)
