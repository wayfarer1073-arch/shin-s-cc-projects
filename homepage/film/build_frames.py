"""구간 영상(src/seg*.mp4)을 이어 웹용 WebP 프레임과 manifest.json을 만든다.

사용: python build_frames.py [--ffmpeg PATH] [--quality 75]
필요: Pillow, numpy, opencv-python-headless, ffmpeg (PATH에 없으면 imageio-ffmpeg 패키지나 --ffmpeg로 지정)
"""
import argparse, json, os, shutil, subprocess, sys, tempfile, time
import numpy as np
import cv2                     # opencv-python-headless: 이음매 다듬기(움직임 지도·색 변환)
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SEGMENTS = [  # (파일, 장 id) — 순서가 곧 영상 순서
    ('seg1.mp4', 'discover'), ('seg2.mp4', 'value'), ('seg3.mp4', 'curate'),
    ('seg4.mp4', 'expand'), ('seg5.mp4', 'daily'), ('seg6a2.mp4', 'daily'), ('seg6b.mp4', 'city'),
]
# 프레임 세트: d = PC(16:9 전체), m = 모바일(가운데 세로 띠만 원본 해상도로 잘라 선명하게)
# 모바일은 16:9 무대의 가운데 약 28%만 화면에 보이므로, 여유를 두고 42%를 잘라 쓴다.
SETS = {
    'd': {'crop': 1.0, 'h': 1080},   # 1920×1080 (원본 해상도)
    'm': {'crop': 0.42, 'h': 800},   # 약 597×800
}
FPS = 24             # 원본 영상과 같은 프레임 수
BASE_WEIGHT = 0.35   # 멈춘 듯한 구간도 최소한의 스크롤 거리를 갖도록 (움직임 중앙값 대비)
# 생성 영상에서 물체 모양이 바뀌는(다시 그려지는) 구간: 그 구간만 빠르게 지나가며 속도만큼 움직임 흐림을 넣어 덜 보이게.
# {파일: (시작, 끝, 가운데 배속)} — 시작·끝은 그 구간 파일의 프레임 번호(앞 구간과 겹치는 첫 장·멈춘 프레임을 뺀 뒤, 0부터)
FAST = {}
# 생성 영상에서 창문·커튼처럼 큰 물체의 모양이 바뀌어 버리는 구간: 모양이 자리 잡은 한 장(plate)을 골라,
# 그 한 장을 확대했다가 천천히 빼는 '뒤로 빠지기'로 바꾼다(한 장이라 모양이 절대 바뀌지 않음).
# 시작은 구간 첫 프레임을 plate 위 같은 자리에 겹쳐 fade장 동안 '초점이 잠깐 풀렸다 맞는' 식으로 넘기고,
# 끝은 실제 영상의 빠지는 속도에 맞춰 넘겨준다. plate는 덜 확대될수록(앞 프레임일수록) 선명하다.
# {파일: dict(plate=plate 프레임 번호, frames=만들 장 수, ramp=출발 가속 장 수, fade=첫 프레임에서 넘어가는 장 수)}
SYNTH = {}
# 앞 구간이 '빛이 하얗게 번졌다 걷히는' 것으로 끝날 때, 그 빛 속에서 장면을 이 구간의 첫 프레임으로 바꿔치기한다.
# seg6a2: 식탁 → 건물 밖을 다시 만든 영상. 시작 이미지를 끝 이미지에서 잘라 다시 그려서 창틀·커튼이 처음부터 끝까지 같다.
# (이전 seg6a는 시작·끝 이미지의 창문이 서로 달라 창틀이 올라오고 커튼이 저절로 걷혔음.) 창고 → 식탁(seg5)의
# 식탁 장면은 구도가 달라서, 빛 번짐이 가장 밝은 순간부터 새 첫 프레임으로 바꿔 끼운다.
FLARE_INTO = set()
# 구간 뒷부분을 다시 만든 영상으로 갈아 끼움: {파일: dict(cut=원래 영상에서 남길 마지막 프레임 번호(0부터), into=이어 붙일 영상, step=몇 장마다 1장)}
# seg5b: 창고 → 빛 → 식탁을 다시 만든 영상. 시작은 seg5의 cut 프레임 그대로, 끝은 seg6a2 첫 장면이라 두 이음매 모두 같은 그림.
# step='match': 이어 붙일 영상의 장을 시간이 아니라 '카메라가 움직인 거리'로 골라, cut 직전의 다가가는 속도를 그대로 이어감
# (생성 영상은 멈춘 상태에서 출발해서, 일정 간격으로 고르면 이음매에서 카메라가 한 번 멈췄다가 느려짐). accel: 장당 속도 증가.
SPLICE = {'seg5.mp4': dict(cut=81, into='seg5b.mp4', step='match', accel=0.0008)}


# 생성 영상이 스스로 아주 천천히 출발해 아주 천천히 멈추면, 재생기의 감속과 겹쳐 늘어져 보인다.
# 카메라가 움직인 거리를 재서, 가운데(순항) 속도 그대로 일정하게 지나가도록 장을 다시 고른다(출발·정지의 부드러움은 재생기가 맡음).
# {파일: dict(cruise=순항 속도로 볼 가운데 구간 비율(앞, 뒤))}
STEADY = {'seg6a2.mp4': dict(cruise=(0.3, 0.7))}   # 식탁 → 건물 밖으로 빠지기


def steady_retime(files, cruise=(0.3, 0.7)):
    """files를 카메라 거리 기준으로 일정한 속도가 되게 다시 고른다. 첫 장·끝 장은 그대로, 사이는 가장 가까운 장."""
    d = [0.0]
    for i in range(1, len(files)):
        z, n = _zoom_step(files[i - 1], files[i])
        d.append(abs(z) if z is not None and n >= 10 else 0.0)
    D = np.cumsum(d)
    a, b = int(len(files) * cruise[0]), int(len(files) * cruise[1])
    v = (D[b] - D[a]) / max(1, b - a)                 # 순항 속도(장당 거리)
    n = max(2, int(round(D[-1] / v)) + 1)               # 이 속도로 끝까지 가는 장 수
    targets = np.linspace(0, D[-1], n)
    pos = np.interp(targets, D, np.arange(len(files)))
    pos[0], pos[-1] = 0, len(files) - 1
    # 두 장을 섞지 않고 가장 가까운 장을 씀(섞으면 가는 창틀이 두 겹으로 비침)
    return [files[min(len(files) - 1, int(round(p)))] for p in pos]


def _zoom_step(a_path, b_path):
    """a → b 사이 카메라가 다가간 정도(크기 비율의 로그)와 맞은 특징점 수. 작게 줄여 빠르게."""
    sift = cv2.SIFT_create(3000)
    A = cv2.resize(cv2.imread(a_path, cv2.IMREAD_GRAYSCALE), (960, 540))
    B = cv2.resize(cv2.imread(b_path, cv2.IMREAD_GRAYSCALE), (960, 540))
    ka, da = sift.detectAndCompute(A, None); kb, db = sift.detectAndCompute(B, None)
    if da is None or db is None or len(ka) < 8 or len(kb) < 8:
        return None, 0
    good = [m for m, n in cv2.BFMatcher().knnMatch(da, db, k=2) if m.distance < 0.75 * n.distance]
    if len(good) < 8:
        return None, 0
    M, inl = cv2.estimateAffinePartial2D(np.float32([ka[m.queryIdx].pt for m in good]), np.float32([kb[m.trainIdx].pt for m in good]),
                                         method=cv2.RANSAC, ransacReprojThreshold=3)
    if M is None:
        return None, 0
    return float(np.log(np.sqrt(abs(np.linalg.det(M[:, :2]))))), int(inl.sum())


def match_retime(prev_a, prev_b, extra, accel, min_inliers=20):
    """extra[0]은 prev_b와 같은 그림. prev_a → prev_b의 다가가는 속도에서 출발해 장마다 accel씩 빨라지도록,
    extra에서 카메라 거리 기준으로 장을 고른다. 특징점이 안 잡히는 구간(빛 번짐)부터는 마지막 간격을 그대로 씀."""
    v, _ = _zoom_step(prev_a, prev_b)
    v0 = v
    D, last = [0.0], len(extra) - 1          # extra 각 장까지의 누적 거리
    for i in range(1, len(extra)):
        d, n = _zoom_step(extra[i - 1], extra[i])
        if d is None or n < min_inliers:
            last = i - 1; break
        D.append(D[-1] + max(0.0, d))
    # 거리 → 장 번호(소수): 두 장 사이는 섞어서 씀(빠르게 다가가는 장면이라 섞은 자리는 움직임 흐림처럼 보임)
    pos, x = [], 0.0
    while True:
        target = np.interp(x, range(last + 1), D) + v
        if target > D[last]:
            break
        x = float(np.interp(target, D, range(last + 1)))
        pos.append(x); v += accel
    gap = (pos[-1] - pos[-2]) if len(pos) > 1 else 2.0
    gap = max(gap, 2.0)                                # 빛 번짐 이후: 마지막 간격(최소 2장)
    while x + gap < len(extra) - 1:
        x += gap; pos.append(x)
    pos.append(len(extra) - 1)                         # 끝 장(다음 구간 첫 장면)은 꼭 넣음
    print(f'    거리 맞춤: 출발 속도 {np.exp(v0):.4f}/장, 측정 가능 {last}장, 고른 장 {len(pos)}: '
          + ' '.join(f'{p:.1f}' for p in pos[:12]) + ' …', flush=True)
    out = []
    for p in pos:
        i, f = int(p), p - int(p)
        if p > last:                                   # 빛 번짐 → 식탁: 섞으면 창틀이 두 겹으로 보여 가장 가까운 장 그대로
            out.append(extra[min(len(extra) - 1, int(round(p)))]); continue
        out.append(extra[i] if f < 0.05 or i + 1 >= len(extra) else extra[i + 1] if f > 0.95
                   else ((extra[i], 1 - f), (extra[i + 1], f)))
    return out


def find_ffmpeg(arg):
    if arg:
        return arg
    if shutil.which('ffmpeg'):
        return 'ffmpeg'
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        sys.exit('ffmpeg를 찾을 수 없습니다. --ffmpeg 경로를 주거나 imageio-ffmpeg를 설치하세요.')


def extract(ffmpeg, mp4, out_dir):
    subprocess.run([ffmpeg, '-loglevel', 'error', '-i', mp4, '-vf', f'fps={FPS},scale=1920:1080,setsar=1', os.path.join(out_dir, '%04d.png')], check=True)
    return sorted(os.path.join(out_dir, f) for f in os.listdir(out_dir))


def motion(a, b):
    A = np.asarray(a.resize((320, 180)), dtype=np.float32)
    B = np.asarray(b.resize((320, 180)), dtype=np.float32)
    return float(np.abs(A - B).mean())


HERO = os.path.join(HERE, '..', 'assets', 'images', 'jamsil-hero-3840.webp')   # 영상이 도착하는 메인 사진


def tone_params(last_path, hero_path):
    """마지막 프레임과 메인 사진의 채널별 평균·표준편차로 선형 보정 값(gain, off)을 구한다."""
    last = Image.open(last_path).convert('RGB')
    hero = np.asarray(Image.open(hero_path).convert('RGB').resize(last.size, Image.LANCZOS), dtype=np.float32)
    last = np.asarray(last, dtype=np.float32)
    mu_s, sd_s = last.reshape(-1, 3).mean(0), last.reshape(-1, 3).std(0) + 1e-6
    mu_t, sd_t = hero.reshape(-1, 3).mean(0), hero.reshape(-1, 3).std(0)
    gain = sd_t / sd_s
    return gain, mu_t - mu_s * gain


def tone_apply(im, gain, off, t):
    """마지막 구간 안의 위치 t(0~1)만큼 보정을 섞는다 — 부드럽게 시작해 부드럽게 끝나는 곡선."""
    w = t * t * (3 - 2 * t)
    a = np.asarray(im, dtype=np.float32)
    return Image.fromarray(np.clip(a + (a * gain + off - a) * w, 0, 255).astype(np.uint8))


# ── 이음매 다듬기: 구간 영상을 따로 생성해서 이음매마다 움직임·색·위치가 조금씩 어긋난다 ──
JOIN_W = 12            # 이음매 뒤 이만큼의 프레임에 걸쳐 색·위치 차이를 서서히 풀어 줌
HOLD_RATIO = 0.4       # 앞 구간 움직임의 이 비율보다 덜 움직이는 '멈춘' 프레임은 다음 구간 시작에서 뺌
HOLD_MAX = 12          # 한 이음매에서 빼는 최대 프레임 수
HOLD_MAX_SEG = {'seg6b.mp4': 24}   # 건물 밖 → 도시: 생성 영상이 한참 멈춰 있다 출발해서 더 많이 뺌
JOIN_FLOW = 0.5        # 위치 어긋남을 얼마나 당겨 맞출지(1이면 완전히, 0.5면 절반 — 움직임이 이어지는 느낌을 남김)
# 이음매 양쪽이 이미 같은 그림이 되도록 만든 구간은 위치 당기기를 끔 — 그림이 거의 같아도 움직임 지도가 직선을 물결처럼 휘게 함
# (seg6a2: 식탁에서 멈춘 뒤 빠져나가기 시작할 때 창틀이 휘던 부분)
JOIN_COLOR_ONLY = {'seg6a2.mp4', 'seg6b.mp4'}   # seg6b: 건물 밖 → 도시로 넘어갈 때 창틀 가로대가 휘던 부분


def _small_gray(path):
    return cv2.resize(cv2.imread(path, cv2.IMREAD_GRAYSCALE), (160, 90)).astype(np.float32)


def held_frames(prev_tail, files, limit=HOLD_MAX):
    """다음 구간 첫머리에서 거의 멈춘 프레임 수(최대 limit). 앞 구간이 움직이다 끝났을 때만(움직임 → 멈춤 → 움직임 덜컥을 없앰)."""
    # 앞 구간 끝에 섞은 장((경로, 비율) 묶음)이 있으면 그 첫 장으로 움직임을 잼
    g = [_small_gray(p if isinstance(p, str) else p[0][0]) for p in prev_tail]
    before = float(np.mean([np.abs(g[i + 1] - g[i]).mean() for i in range(len(g) - 1)])) if len(g) > 1 else 0
    if before < 1.0:
        return 0
    j = 0
    while j < min(limit, len(files) - 2) and np.abs(_small_gray(files[j + 1]) - _small_gray(files[j])).mean() < HOLD_RATIO * before:
        j += 1
    return j


def join_params(a_path, b_path):
    """앞 구간 마지막(a)과 다음 구간 첫 프레임(b)의 위치 어긋남(조밀한 움직임 지도)과 색 차이(Lab 평균·표준편차)."""
    A, B = cv2.imread(a_path), cv2.imread(b_path)
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    flow = cv2.GaussianBlur(dis.calc(cv2.cvtColor(A, cv2.COLOR_BGR2GRAY), cv2.cvtColor(B, cv2.COLOR_BGR2GRAY), None), (0, 0), 6)
    la = cv2.cvtColor(A, cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
    lb = cv2.cvtColor(B, cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
    gain = la.std(0) / (lb.std(0) + 1e-6)
    return flow, gain, la.mean(0) - lb.mean(0) * gain


def join_apply(im, flow, gain, off, s):
    """다음 구간 프레임(im, PIL RGB)을 s(1→0)만큼 앞 구간 쪽 위치·색으로 당김."""
    F = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR).astype(np.float32)
    h, w = F.shape[:2]
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    F = cv2.remap(F, gx + flow[..., 0] * s * JOIN_FLOW, gy + flow[..., 1] * s * JOIN_FLOW, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    lab = cv2.cvtColor(np.clip(F, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
    lab = lab + (lab * gain + off - lab) * s
    return Image.fromarray(cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB))


def retime(files, a, b, peak):
    """files[a:b]를 가운데로 갈수록 빠르게(최대 peak배) 지나가게 다시 고른다. 빨라진 만큼 앞뒤 프레임을 섞어(움직임 흐림)
    한 장으로 만든다. 섞을 프레임은 (경로, 비율) 목록으로 돌려주고, 바깥 프레임은 그대로 둔다."""
    out = list(files[:a])
    p = float(a)
    while p < b:
        u = (p - a) / (b - a)
        step = 1 + (peak - 1) * np.sin(np.pi * u) ** 2       # 1 → peak → 1, 부드럽게
        lo, hi = p - step / 2, p + step / 2                  # 이 장이 대표하는 구간(셔터가 열린 시간)
        idx = range(max(0, int(np.floor(lo))), min(len(files) - 1, int(np.ceil(hi))) + 1)
        w = [max(0.0, min(hi, i + 0.5) - max(lo, i - 0.5)) for i in idx]
        s = sum(w)
        out.append(tuple((files[i], wi / s) for i, wi in zip(idx, w) if wi > 1e-3) if s > 0 else files[int(round(p))])
        p += step
    out.extend(files[b:])
    return out


def _similarity(a_path, b_path):
    """a 화면이 b 화면의 어디에 해당하는지(크기·위치) — SIFT 특징점으로 찾은 2×3 변환(a 좌표 → b 좌표)."""
    sift = cv2.SIFT_create(8000)
    A, B = cv2.imread(a_path, cv2.IMREAD_GRAYSCALE), cv2.imread(b_path, cv2.IMREAD_GRAYSCALE)
    ka, da = sift.detectAndCompute(A, None); kb, db = sift.detectAndCompute(B, None)
    good = [x for x, y in cv2.BFMatcher().knnMatch(da, db, k=2) if x.distance < 0.75 * y.distance]
    M, _ = cv2.estimateAffinePartial2D(np.float32([ka[g.queryIdx].pt for g in good]), np.float32([kb[g.trainIdx].pt for g in good]),
                                       method=cv2.RANSAC, ransacReprojThreshold=4)
    return M


def synth_pullback(files, plate, frames, ramp, fade):
    """files[0..plate]를 'plate 한 장을 확대했다가 빼는' 프레임 frames장으로 바꾼다(SYNTH 설명 참고)."""
    first, pl = files[0], files[plate]
    M = _similarity(first, pl)                                   # 첫 프레임 → plate 좌표
    s0 = float(np.sqrt(abs(np.linalg.det(M[:, :2]))))           # 첫 프레임이 plate에서 차지하는 크기(1보다 작음)
    # 실제 영상이 plate 직후 빠지는 속도(한 장당 크기 비율의 로그) — 여기서 끝 속도를 맞춘다
    Mn = _similarity(pl, files[min(len(files) - 1, plate + 6)])
    v_end = -np.log(float(np.sqrt(abs(np.linalg.det(Mn[:, :2]))))) / 6
    D = -np.log(s0)                                              # 지나야 할 로그 크기 거리
    # 속도: 0에서 ramp장 동안 v까지 올렸다가 유지. 총 거리가 D가 되도록 v를 정하되 끝 속도와 너무 다르면 frames로 맞춤
    v = D / (frames - ramp / 2)
    print(f'    뒤로 빠지기: 확대 {1 / s0:.2f}배 → 1배, {frames}장, 끝 속도 {v:.4f} (실제 영상 {v_end:.4f})', flush=True)
    W, H = Image.open(pl).size
    fix = M @ np.array([0, 0, 1.0])                               # 확대 기준점 계산용
    items = []
    for t in range(1, frames + 1):
        dist = v * t * t / (2 * ramp) if t <= ramp else v * ramp / 2 + v * (t - ramp)
        k = min(1.0, dist / D)                                    # 0 → 1 (로그 크기 기준 진행도)
        s = s0 ** (1 - k)                                         # 화면이 plate에서 차지하는 크기: s0 → 1
        # 화면 사각형: 크기 s, 왼쪽 위 = 첫 프레임 자리에서 (0,0)으로 크기에 비례해 이동(한 점을 기준으로 빠지는 카메라)
        r = (s - s0) / (1 - s0)
        tl = fix * (1 - r)
        u = min(1.0, t / fade) if fade else 1.0                   # 첫 프레임 → plate 넘어가기 진행도(1이면 끝)
        items.append(('synth', first, pl, M, float(s), float(tl[0]), float(tl[1]), float(u), W, H))
    still = ('synth', first, pl, M, s0, float(fix[0]), float(fix[1]), 1.0, W, H)   # 첫 프레임 자리 그대로의 plate 화면
    return items + list(files[plate + 1:]), still


FLARE_GLOW = 30    # 빛 번짐 바꿔치기: 앞 구간의 빛을 이만큼 흐려서 새 장면 위에 얹음


def flare_swap(paths, still, look=40):
    """앞 구간 끝의 '빛이 하얗게 번졌다 걷히는' 부분에서, 가장 밝은 장부터 장면을 still(경로 또는 항목)로 바꿔치기한다.
    빛은 원래 프레임이 마지막 프레임보다 얼마나 '빛이 더해졌는지'(스크린 합성 기준)를 크게 흐려 얹으므로
    번짐은 그대로 남고 장면만 바뀐다(가장 밝은 순간이라 안 보임)."""
    tail = range(max(0, len(paths) - look), len(paths))
    bright = [float(cv2.resize(cv2.imread(paths[i], cv2.IMREAD_GRAYSCALE), (160, 90)).mean()) for i in tail]
    peak = list(tail)[int(np.argmax(bright))]
    last = paths[-1]
    for i in range(peak, len(paths)):
        paths[i] = ('glow', paths[i], last, still)
    return len(paths) - peak, max(bright)


def _render_glow(item):
    _, cur, last, still = item
    base = np.asarray(load_item(still), dtype=np.float32) / 255
    a = cv2.GaussianBlur(np.asarray(Image.open(cur).convert('RGB'), dtype=np.float32) / 255, (0, 0), FLARE_GLOW)
    b = cv2.GaussianBlur(np.asarray(Image.open(last).convert('RGB'), dtype=np.float32) / 255, (0, 0), FLARE_GLOW)
    light = np.clip(1 - (1 - a) / np.maximum(1 - b, 0.05), 0, 1)   # a = screen(b, light) 를 풀어서 구한 빛
    return Image.fromarray((np.clip(1 - (1 - base) * (1 - light), 0, 1) * 255).astype(np.uint8))


SYNTH_BLUR = 4.0   # 넘어가는 동안 초점이 잠깐 풀리는 정도(px) — 두 장면의 램프·커튼 모양 차이와 확대된 plate의 뭉개짐을 가림


def _render_synth(item):
    _, first, pl, M, s, x0, y0, u, W, H = item
    P = cv2.imread(pl)
    # plate의 (x0, y0)부터 크기 s인 사각형을 화면 전체로
    S = np.array([[1 / s, 0, -x0 / s], [0, 1 / s, -y0 / s]], dtype=np.float64)
    out = cv2.warpAffine(P, S, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    if u < 1:
        # 첫 프레임(초점이 맞은 장면)에서 plate로 '초점이 잠깐 풀렸다 다시 맞는' 식으로 넘어간다:
        # 색은 첫 프레임 쪽에서 출발해 plate 색으로, 흐림은 가운데서 가장 크게, 섞는 비율은 부드럽게.
        e = u * u * (3 - 2 * u)
        A = cv2.imread(first)
        SA = np.vstack([S, [0, 0, 1]]) @ np.vstack([M, [0, 0, 1]])
        wa = cv2.warpAffine(A, SA[:2], (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
        m = cv2.warpAffine(np.full(A.shape[:2], 255, np.uint8), SA[:2], (W, H))
        # 위치는 맞춰 끌어당기지 않는다(움직임 지도로 당기면 창틀이 휘거나 찢어짐) — 흐림 속에서 그냥 섞는다.
        # 색: plate를 첫 프레임의 밝기·대비(Lab 평균·표준편차)에서 출발시켜 원래 색으로
        lo, la = cv2.cvtColor(out, cv2.COLOR_BGR2LAB).astype(np.float32), cv2.cvtColor(wa, cv2.COLOR_BGR2LAB).astype(np.float32)
        so, sa = lo.reshape(-1, 3).std(0) + 1e-6, la.reshape(-1, 3).std(0)
        g = sa / so; o = la.reshape(-1, 3).mean(0) - lo.reshape(-1, 3).mean(0) * g
        lo = lo + (lo * g + o - lo) * (1 - e)
        out = cv2.cvtColor(np.clip(lo, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
        # 초점: 가운데(e=0.5)에서 가장 흐리게
        b = SYNTH_BLUR * np.sin(np.pi * e)
        if b > 0.3:
            out = cv2.GaussianBlur(out, (0, 0), b)
            wa = cv2.GaussianBlur(wa, (0, 0), b)
        m = cv2.GaussianBlur(m, (0, 0), 12).astype(np.float32)[..., None] / 255 * (1 - e)
        out = (out.astype(np.float32) * (1 - m) + wa.astype(np.float32) * m).astype(np.uint8)
    return Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGR2RGB))


def load_item(item):
    """프레임 하나: 경로면 그대로, (경로, 비율) 묶음이면 섞어서, ('synth', …)면 한 장으로 만든 뒤로 빠지기."""
    if isinstance(item, str):
        return Image.open(item).convert('RGB')
    if item and item[0] == 'synth':
        return _render_synth(item)
    if item and item[0] == 'glow':
        return _render_glow(item)
    acc = None
    for path, w in item:
        a = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32) * w
        acc = a if acc is None else acc + a
    return Image.fromarray(np.clip(acc, 0, 255).astype(np.uint8))


def build(ffmpeg, quality):
    """프레임이 많아(24fps·1920) 전부 메모리에 올리지 않고, 디스크의 PNG를 한 장씩 처리한다."""
    src = os.path.join(HERE, 'src')
    frames_dir = os.path.join(HERE, 'frames')
    shutil.rmtree(frames_dir, ignore_errors=True)
    for key in SETS:
        os.makedirs(os.path.join(frames_dir, key))

    paths, chapters, keys = [], [], []   # keys: 구간 이음매(전환이 끝난 깨끗한 장면) 프레임, 0부터
    joins = []                            # (다음 구간 첫 프레임 번호(0부터), 앞 구간 마지막 파일, 다음 구간 첫 파일)
    with tempfile.TemporaryDirectory() as tmp:
        for i, (name, chap) in enumerate(SEGMENTS):
            seg_dir = os.path.join(tmp, str(i)); os.makedirs(seg_dir)
            files = extract(ffmpeg, os.path.join(src, name), seg_dir)
            if name in SPLICE:
                sp = SPLICE[name]
                sp_dir = os.path.join(tmp, f'{i}b'); os.makedirs(sp_dir)
                extra = extract(ffmpeg, os.path.join(src, sp['into']), sp_dir)
                n0 = len(files)
                if sp.get('step') == 'match':
                    tail = match_retime(files[sp['cut'] - 1], files[sp['cut']], extra, sp.get('accel', 0.0))
                else:
                    tail = extra[1::sp.get('step', 1)]    # extra[0]은 cut 프레임과 같은 그림
                files = files[:sp['cut'] + 1] + tail
                print(f'  {name}: {sp["cut"]}번 뒤를 {sp["into"]}로 갈아 끼움(프레임 {n0} → {len(files)})', flush=True)
            if paths:
                files = files[1:]           # 앞 구간 마지막 프레임과 같은 장면이므로 하나 버림
                drop = held_frames(paths[-6:], files, HOLD_MAX_SEG.get(name, HOLD_MAX))
                if drop:
                    print(f'  {name}: 시작의 멈춘 프레임 {drop}장 뺌', flush=True)
                files = files[drop:]
                joins.append((len(paths), paths[-1], files[0], name))
            if name in SYNTH:
                n0 = len(files)
                cfg = dict(SYNTH[name]); flare = cfg.pop('flare', False)
                files, still = synth_pullback(files, **cfg)
                print(f'  {name}: 모양이 바뀌던 구간을 한 장으로 만든 뒤로 빠지기로(프레임 {n0} → {len(files)})', flush=True)
                if flare:
                    n, b = flare_swap(paths, still)
                    joins.pop()                     # 앞 구간 끝이 이미 plate 화면이라 이음매 다듬기가 필요 없음
                    print(f'    앞 구간 빛 번짐(밝기 {b:.0f}) 속에서 장면 바꿔치기: 마지막 {n}장', flush=True)
            if name in FLARE_INTO:
                n, b = flare_swap(paths, files[0])
                joins.pop()                         # 앞 구간 끝이 이미 이 구간 첫 프레임이라 이음매 다듬기가 필요 없음
                print(f'  {name}: 앞 구간 빛 번짐(밝기 {b:.0f}) 속에서 첫 프레임으로 바꿔치기, 마지막 {n}장', flush=True)
            if name in FAST:
                n0 = len(files)
                files = retime(files, *FAST[name])
                print(f'  {name}: 모양이 바뀌는 구간을 빠르게(프레임 {n0} → {len(files)})', flush=True)
            if name in STEADY:
                n0 = len(files)
                files = steady_retime(files, **STEADY[name])
                print(f'  {name}: 카메라 속도를 고르게(프레임 {n0} → {len(files)})', flush=True)
            start = len(paths) + 1
            last_seg_start = len(paths)             # 마지막 구간의 첫 프레임(0부터)
            paths.extend(files)
            keys.append(len(paths) - 1)
            end = len(paths)
            if chapters and chapters[-1]['id'] == chap:
                chapters[-1]['end'] = end
            else:
                # 각 구간은 앞 장면에서 시작해 중간쯤 새 장면으로 바뀌므로, 장 문구는 구간 중간부터
                cut = start if not chapters else start + (end - start + 1) // 2
                if chapters: chapters[-1]['end'] = cut - 1
                chapters.append({'id': chap, 'start': cut, 'end': end})

        tone = None
        if os.path.exists(HERO):                      # 마지막 구간의 톤을 메인 사진에 맞춤
            tone = tone_params(paths[-1], HERO)
            print('tone match gain', np.round(tone[0], 3), 'offset', np.round(tone[1], 1))
        n_last = len(paths) - last_seg_start
        join_fx = []
        for start, a, b, nm in joins:
            flow, gain, off = join_params(a, b)
            if nm in JOIN_COLOR_ONLY:
                flow = np.zeros_like(flow)     # 위치는 당기지 않음(색만 맞춤)
            join_fx.append((start, flow, gain, off))

        sets, moves, prev = {}, [], None
        for k, p in enumerate(paths, 1):
            im = load_item(p)
            for start, flow, gain, off in join_fx:          # 이음매 뒤 JOIN_W장: 앞 구간 쪽으로 당긴 정도를 1→0으로
                if start <= k - 1 < start + JOIN_W:
                    t = (k - start) / (JOIN_W + 1)
                    im = join_apply(im, flow, gain, off, 1 - t * t * (3 - 2 * t))
            if tone and k - 1 >= last_seg_start:
                im = tone_apply(im, *tone, (k - last_seg_start) / n_last)
            if prev is not None:
                moves.append(motion(prev, im))
            prev = im.resize((320, 180))
            for key, cfg in SETS.items():
                W, H = im.size
                cw = round(W * cfg['crop'])
                src_im = im.crop(((W - cw) // 2, 0, (W - cw) // 2 + cw, H)) if cw < W else im
                h = cfg['h']; w = round(h * src_im.width / src_im.height)
                src_im.resize((w, h), Image.LANCZOS).save(os.path.join(frames_dir, key, f'{k:04d}.webp'), quality=quality, method=6)
                sets[key] = {'w': w, 'h': h, 'crop': cfg['crop']}
            if k % 100 == 0:
                print(f'  {k}/{len(paths)}', flush=True)

        base = BASE_WEIGHT * float(np.median(moves))
        weights = [base + m for m in moves]
        total = sum(weights)
        stops, acc = [0.0], 0.0
        for w in weights:
            acc += w; stops.append(round(acc / total, 5))
        stops[-1] = 1.0

        sizes = {key: sum(os.path.getsize(os.path.join(frames_dir, key, f)) for f in os.listdir(os.path.join(frames_dir, key)))
                 for key in SETS}

    # v: 만든 시각. 재생기가 프레임 주소 뒤에 붙여, 다시 만든 프레임을 브라우저가 새로 받게 함
    manifest = {'v': int(time.time()), 'fps': FPS, 'count': len(paths), 'sets': sets, 'chapters': chapters, 'stops': stops, 'keys': keys}
    with open(os.path.join(HERE, 'manifest.json'), 'w', encoding='utf-8') as fh:
        json.dump(manifest, fh, ensure_ascii=False, separators=(',', ':'))
    return manifest, sizes


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--ffmpeg')
    ap.add_argument('--quality', type=int, default=75)
    a = ap.parse_args()
    m, sizes = build(find_ffmpeg(a.ffmpeg), a.quality)
    print('frames', m['count'], 'chapters', [(c['id'], c['start'], c['end']) for c in m['chapters']])
    for key, s in sizes.items():
        print(f"{key} {m['sets'][key]['w']}x{m['sets'][key]['h']}: {s / 1e6:.1f} MB")
