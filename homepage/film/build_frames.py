"""구간 영상(src/seg*.mp4)을 이어 웹용 WebP 프레임과 manifest.json을 만든다.

사용: python build_frames.py [--ffmpeg PATH] [--quality 70]
필요: Pillow, numpy, ffmpeg (PATH에 없으면 imageio-ffmpeg 패키지나 --ffmpeg로 지정)
"""
import argparse, json, os, shutil, subprocess, sys, tempfile
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SEGMENTS = [  # (파일, 장 id) — 순서가 곧 영상 순서
    ('seg1.mp4', 'discover'), ('seg2.mp4', 'value'), ('seg3.mp4', 'curate'),
    ('seg4.mp4', 'expand'), ('seg5.mp4', 'daily'), ('seg6a.mp4', 'daily'), ('seg6b.mp4', 'city'),
]
# 프레임 세트: d = PC(16:9 전체), m = 모바일(가운데 세로 띠만 원본 해상도로 잘라 선명하게)
# 모바일은 16:9 무대의 가운데 약 28%만 화면에 보이므로, 여유를 두고 42%를 잘라 쓴다.
SETS = {
    'd': {'crop': 1.0, 'h': 810},    # 1440×810
    'm': {'crop': 0.42, 'h': 800},   # 약 597×800
}
FPS = 10             # 화면에서는 프레임 사이를 섞어 그리므로 10fps로도 부드럽다
BASE_WEIGHT = 0.35   # 멈춘 듯한 구간도 최소한의 스크롤 거리를 갖도록 (움직임 중앙값 대비)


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


def tone_match(frames, start_idx, hero_path):
    """마지막 구간(start_idx부터 끝까지)의 색을 메인 사진 쪽으로 서서히 맞춘다.
    마지막 프레임과 사진의 채널별 평균·표준편차로 선형 보정 값을 구하고, 구간 안에서 0→1로 섞는다."""
    hero = np.asarray(Image.open(hero_path).convert('RGB').resize(frames[-1].size, Image.LANCZOS), dtype=np.float32)
    last = np.asarray(frames[-1], dtype=np.float32)
    mu_s, sd_s = last.reshape(-1, 3).mean(0), last.reshape(-1, 3).std(0) + 1e-6
    mu_t, sd_t = hero.reshape(-1, 3).mean(0), hero.reshape(-1, 3).std(0)
    gain, off = sd_t / sd_s, mu_t - mu_s * (sd_t / sd_s)
    n = len(frames) - start_idx
    for j in range(n):
        t = (j + 1) / n
        w = t * t * (3 - 2 * t)                       # 부드럽게 시작해 부드럽게 끝나는 곡선
        a = np.asarray(frames[start_idx + j], dtype=np.float32)
        b = a * gain + off
        frames[start_idx + j] = Image.fromarray(np.clip(a + (b - a) * w, 0, 255).astype(np.uint8))
    return gain, off


def build(ffmpeg, quality):
    src = os.path.join(HERE, 'src')
    frames_dir = os.path.join(HERE, 'frames')
    shutil.rmtree(frames_dir, ignore_errors=True)
    for key in SETS:
        os.makedirs(os.path.join(frames_dir, key))

    frames, chapters = [], []
    with tempfile.TemporaryDirectory() as tmp:
        for i, (name, chap) in enumerate(SEGMENTS):
            seg_dir = os.path.join(tmp, str(i)); os.makedirs(seg_dir)
            files = extract(ffmpeg, os.path.join(src, name), seg_dir)
            if frames:
                files = files[1:]           # 앞 구간 마지막 프레임과 같은 장면이므로 하나 버림
            start = len(frames) + 1
            last_seg_start = len(frames)            # 마지막 구간의 첫 프레임(0부터)
            for f in files:
                frames.append(Image.open(f).convert('RGB'))
            end = len(frames)
            if chapters and chapters[-1]['id'] == chap:
                chapters[-1]['end'] = end
            else:
                # 각 구간은 앞 장면에서 시작해 중간쯤 새 장면으로 바뀌므로, 장 문구는 구간 중간부터
                cut = start if not chapters else start + (end - start + 1) // 2
                if chapters: chapters[-1]['end'] = cut - 1
                chapters.append({'id': chap, 'start': cut, 'end': end})

        if os.path.exists(HERO):                      # 마지막 구간의 톤을 메인 사진에 맞춤
            gain, off = tone_match(frames, last_seg_start, HERO)
            print('tone match gain', np.round(gain, 3), 'offset', np.round(off, 1))

        moves = [motion(frames[k], frames[k + 1]) for k in range(len(frames) - 1)]
        base = BASE_WEIGHT * float(np.median(moves))
        weights = [base + m for m in moves]
        total = sum(weights)
        stops, acc = [0.0], 0.0
        for w in weights:
            acc += w; stops.append(round(acc / total, 5))
        stops[-1] = 1.0

        sizes, sets = {}, {}
        for key, cfg in SETS.items():
            d = os.path.join(frames_dir, key)
            for k, im in enumerate(frames, 1):
                W, H = im.size
                cw = round(W * cfg['crop'])
                src_im = im.crop(((W - cw) // 2, 0, (W - cw) // 2 + cw, H)) if cw < W else im
                h = cfg['h']; w = round(h * src_im.width / src_im.height)
                src_im.resize((w, h), Image.LANCZOS).save(os.path.join(d, f'{k:04d}.webp'), quality=quality, method=6)
            sets[key] = {'w': w, 'h': h, 'crop': cfg['crop']}
            sizes[key] = sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d))

    manifest = {'fps': FPS, 'count': len(frames), 'sets': sets, 'chapters': chapters, 'stops': stops}
    with open(os.path.join(HERE, 'manifest.json'), 'w', encoding='utf-8') as fh:
        json.dump(manifest, fh, ensure_ascii=False, separators=(',', ':'))
    return manifest, sizes


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--ffmpeg')
    ap.add_argument('--quality', type=int, default=60)
    a = ap.parse_args()
    m, sizes = build(find_ffmpeg(a.ffmpeg), a.quality)
    print('frames', m['count'], 'chapters', [(c['id'], c['start'], c['end']) for c in m['chapters']])
    for key, s in sizes.items():
        print(f"{key} {m['sets'][key]['w']}x{m['sets'][key]['h']}: {s / 1e6:.1f} MB")
