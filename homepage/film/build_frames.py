"""구간 영상(src/seg*.mp4)을 이어 웹용 WebP 프레임과 manifest.json을 만든다.

사용: python build_frames.py [--ffmpeg PATH] [--quality 75]
필요: Pillow, numpy, ffmpeg (PATH에 없으면 imageio-ffmpeg 패키지나 --ffmpeg로 지정)
"""
import argparse, json, os, shutil, subprocess, sys, tempfile, time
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
    'd': {'crop': 1.0, 'h': 1080},   # 1920×1080 (원본 해상도)
    'm': {'crop': 0.42, 'h': 800},   # 약 597×800
}
FPS = 24             # 원본 영상과 같은 프레임 수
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


def build(ffmpeg, quality):
    """프레임이 많아(24fps·1920) 전부 메모리에 올리지 않고, 디스크의 PNG를 한 장씩 처리한다."""
    src = os.path.join(HERE, 'src')
    frames_dir = os.path.join(HERE, 'frames')
    shutil.rmtree(frames_dir, ignore_errors=True)
    for key in SETS:
        os.makedirs(os.path.join(frames_dir, key))

    paths, chapters = [], []
    with tempfile.TemporaryDirectory() as tmp:
        for i, (name, chap) in enumerate(SEGMENTS):
            seg_dir = os.path.join(tmp, str(i)); os.makedirs(seg_dir)
            files = extract(ffmpeg, os.path.join(src, name), seg_dir)
            if paths:
                files = files[1:]           # 앞 구간 마지막 프레임과 같은 장면이므로 하나 버림
            start = len(paths) + 1
            last_seg_start = len(paths)             # 마지막 구간의 첫 프레임(0부터)
            paths.extend(files)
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

        sets, moves, prev = {}, [], None
        for k, p in enumerate(paths, 1):
            im = Image.open(p).convert('RGB')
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
    manifest = {'v': int(time.time()), 'fps': FPS, 'count': len(paths), 'sets': sets, 'chapters': chapters, 'stops': stops}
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
