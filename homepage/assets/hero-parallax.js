// 메인 화면(잠실 사진) 시점 이동: 커서를 따라 카메라가 살짝 움직이는 것처럼,
// 가까운 건물은 많이, 한강·하늘은 거의 움직이지 않게 그린다.
// 사진 위에 WebGL 캔버스를 겹쳐 그리고, 원래 <img>는 그 아래에 그대로 둔다
// (그래픽을 못 쓰는 환경·파트너 화면(메뉴)·마커 편집 때는 원래 사진이 보임).
//
// 두 겹으로 그린다:
//  - 배경 겹: 도시·한강·하늘. 깊이 지도(R)를 크게 흐려 두어 고무판처럼 부드럽게 휘어짐(경계선·잔상 없음)
//  - 타워 겹: 롯데월드타워만 오려 낸 것(jamsil-hero-tower.webp의 투명도). 휘지 않고 한 덩어리로 움직임.
//    윤곽은 고객이 직접 딴 마스크 + 바깥 빛 테두리 2~3px. 타워 깊이는 위→아래 직선(휘지 않게), 바닥은 땅과 같은 깊이
//    타워가 비켜난 자리는 같은 파일의 색(타워를 지우고 하늘·도시로 채운 배경)으로 메움
// 커서가 가운데일 때는 원본 사진과 같은 화면(영상 마지막 장면과 그대로 이어짐).
// 깊이 지도·타워 파일은 Depth Anything V2 Small(상업 사용 가능) 결과로 만듦.
const MAX = 14;          // 가장 가까운 곳이 움직이는 최대 거리(px)
const FOCUS = 0.42;      // 이 깊이는 제자리 — 그보다 가까우면 커서 반대로, 멀면 커서 쪽으로 조금
const FOLLOW = 0.055;    // 커서를 따라가는 속도(작을수록 느긋하게 반 박자 늦게)
const DEPTH_SRC = 'assets/images/jamsil-hero-depth.png';    // R: 배경 깊이, G: 타워 깊이 (밝을수록 가까움)
const TOWER_SRC = 'assets/images/jamsil-hero-tower.webp';   // 색: 타워 뒤를 채운 배경, 투명도: 타워 범위
const TOWER_RECT = [1972 / 3840, 136 / 2160, 304 / 3840, 1396 / 2160];   // 사진에서 타워 파일이 놓이는 자리(x, y, 너비, 높이)

const body = document.body;
const bg = document.getElementById('bg');
const photo = bg && bg.closest('.photo');
const hero = document.querySelector('.hero--map');
const fine = matchMedia('(hover: hover) and (pointer: fine)');
const params = new URLSearchParams(location.search);

if (photo && hero && fine.matches && !params.has('edit')) init();

function loadImage(src) {
  return new Promise((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = src; });
}
function pixels(im) {
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
  return { w: c.width, h: c.height, data: x.getImageData(0, 0, c.width, c.height).data };
}

async function init() {
  const canvas = document.createElement('canvas');
  canvas.className = 'photo__gl';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false });
  if (!gl) return;

  let depthImg, towerImg;
  try {
    [depthImg, towerImg] = await Promise.all([loadImage(DEPTH_SRC), loadImage(TOWER_SRC), bg.decode ? bg.decode() : Promise.resolve()]);
  } catch (e) { return; }

  // 좌표는 사진 기준(왼쪽 위가 0,0). 화면의 각 점이 어느 사진 점에서 왔는지 깊이를 몇 번 되짚어 찾음
  const vs = `#version 300 es
    in vec2 p; out vec2 uv;
    void main() { uv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;
  const fs = `#version 300 es
    precision highp float;
    uniform sampler2D img, depth, tower; uniform vec2 off; uniform float focus; uniform vec4 rect;
    in vec2 uv; out vec4 o;
    vec4 T(vec2 s) {                       // 타워 파일(자리 밖이면 투명)
      vec2 q = (s - rect.xy) / rect.zw;
      return (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) ? vec4(0.) : texture(tower, q);
    }
    void main() {
      vec2 b = uv; for (int i = 0; i < 4; i++) b = uv - (texture(depth, b).r - focus) * off;
      vec2 t = uv; for (int i = 0; i < 3; i++) t = uv - (texture(depth, t).g - focus) * off;
      vec4 tb = T(b);
      vec3 back = mix(texture(img, clamp(b, 0., 1.)).rgb, tb.rgb, tb.a);   // 타워가 있던 자리만 채운 배경으로
      vec3 front = texture(img, clamp(t, 0., 1.)).rgb;
      o = vec4(mix(back, front, T(t).a), 1.);
    }`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const texture = (unit, source, mip) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);   // 큰 사진을 줄여 그릴 때 도시 불빛이 반짝이며 깨지지 않도록
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  texture(0, bg, true);
  texture(1, depthImg, false);
  texture(2, towerImg, true);
  gl.uniform1i(gl.getUniformLocation(prog, 'img'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'depth'), 1);
  gl.uniform1i(gl.getUniformLocation(prog, 'tower'), 2);
  gl.uniform1f(gl.getUniformLocation(prog, 'focus'), FOCUS);
  gl.uniform4fv(gl.getUniformLocation(prog, 'rect'), TOWER_RECT);
  const uOff = gl.getUniformLocation(prog, 'off');

  /* 마커도 자기 자리의 깊이만큼 같이 움직여 건물에 붙어 있게(타워 위 마커는 타워와 함께) */
  const dp = pixels(depthImg), tp = pixels(towerImg);
  const at = (px, x, y, ch) => px.data[(Math.min(px.h - 1, Math.max(0, Math.round(y * (px.h - 1)))) * px.w +
    Math.min(px.w - 1, Math.max(0, Math.round(x * (px.w - 1))))) * 4 + ch];
  const markerDepth = (x, y) => {
    const qx = (x - TOWER_RECT[0]) / TOWER_RECT[2], qy = (y - TOWER_RECT[1]) / TOWER_RECT[3];
    const onTower = qx >= 0 && qy >= 0 && qx <= 1 && qy <= 1 && at(tp, qx, qy, 3) > 128;
    return at(dp, x, y, onTower ? 1 : 0) / 255;
  };
  const markers = [...photo.parentElement.querySelectorAll('.marker')].map(el => ({
    el, d: markerDepth(parseFloat(el.style.left) / 100, parseFloat(el.style.top) / 100)
  }));

  bg.after(canvas);

  let w = 0, h = 0;
  function size() {
    const r = Math.min(devicePixelRatio || 1, 2);
    w = photo.clientWidth; h = photo.clientHeight;
    canvas.width = Math.round(w * r); canvas.height = Math.round(h * r);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // 목표(target)는 커서 위치, 현재(cur)는 그쪽으로 천천히 따라감. -1~1
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, visible = true;
  const allowed = () => visible && body.classList.contains('film-done') && !body.classList.contains('film-on') &&
    !body.classList.contains('menu') && !body.classList.contains('edit');

  function draw() {
    // 커서를 오른쪽·아래로 옮기면 카메라도 그쪽으로 → 가까운 건물은 왼쪽·위로 흐름
    gl.uniform2f(uOff, -cx * MAX / w, -cy * MAX / h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    for (const m of markers) {
      const k = m.d - FOCUS;
      m.el.style.translate = `${(-cx * MAX * k).toFixed(2)}px ${(-cy * MAX * k).toFixed(2)}px`;
    }
  }
  function tick() {
    raf = 0;
    cx += (tx - cx) * FOLLOW; cy += (ty - cy) * FOLLOW;
    if (Math.abs(tx - cx) < 0.0008 && Math.abs(ty - cy) < 0.0008) { cx = tx; cy = ty; draw(); return; }
    draw();
    raf = requestAnimationFrame(tick);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  // 파트너 화면(메뉴)으로 들어가면 바로 원래 사진으로 바꾸고(블러·어둡게 효과가 사진에 걸려 있음) 마커도 제자리로
  function rest() { tx = ty = cx = cy = 0; if (raf) { cancelAnimationFrame(raf); raf = 0; } draw(); }
  new MutationObserver(() => { if (!allowed()) rest(); }).observe(body, { attributes: true, attributeFilter: ['class'] });

  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || !allowed()) return;
    tx = (e.clientX / innerWidth) * 2 - 1;
    ty = (e.clientY / innerHeight) * 2 - 1;
    kick();
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { tx = ty = 0; kick(); });
  addEventListener('resize', () => { size(); draw(); });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (!visible) rest(); }).observe(hero);

  size(); draw();
  canvas.classList.add('on');
}
