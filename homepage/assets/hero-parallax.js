// 메인 화면(잠실 사진) 시점 이동: 커서를 따라 카메라가 살짝 움직이는 것처럼,
// 깊이 지도(밝을수록 가까움)만큼 가까운 건물은 많이, 한강·하늘은 거의 움직이지 않게 그린다.
// 사진 위에 WebGL 캔버스를 겹쳐 그리고, 원래 <img>는 그 아래에 그대로 둔다
// (그래픽을 못 쓰는 환경·파트너 화면(메뉴)·마커 편집 때는 원래 사진이 보임).
const MAX = 14;          // 가장 가까운 곳이 움직이는 최대 거리(px)
const FOCUS = 0.42;      // 이 깊이는 제자리 — 그보다 가까우면 커서 반대로, 멀면 커서 쪽으로 조금
const FOLLOW = 0.055;    // 커서를 따라가는 속도(작을수록 느긋하게 반 박자 늦게)
// 깊이 지도는 일부러 크게 흐리게 만들어 둠(Depth Anything V2 Small 결과에 가우시안 14px):
// 경계가 또렷하면 타워와 하늘 사이에 잔상·경계선이 생기므로, 고무판처럼 부드럽게 휘어지게 함
const DEPTH_SRC = 'assets/images/jamsil-hero-depth.webp';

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

async function init() {
  const canvas = document.createElement('canvas');
  canvas.className = 'photo__gl';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false });
  if (!gl) return;

  let depthImg;
  try {
    [depthImg] = await Promise.all([loadImage(DEPTH_SRC), bg.decode ? bg.decode() : Promise.resolve()]);
  } catch (e) { return; }

  /* 셰이더: 화면의 각 점이 어느 사진 점에서 왔는지 깊이를 몇 번 되짚어 찾음(가려짐 경계가 덜 찢어짐) */
  const vs = `#version 300 es
    in vec2 p; out vec2 uv;
    void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
  const fs = `#version 300 es
    precision highp float;
    uniform sampler2D img, depth; uniform vec2 off; uniform float focus;
    in vec2 uv; out vec4 o;
    void main() {
      vec2 s = uv;
      for (int i = 0; i < 5; i++) s = uv - (texture(depth, s).r - focus) * off;
      o = texture(img, clamp(s, vec2(0.), vec2(1.)));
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
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);   // 큰 사진을 줄여 그릴 때 도시 불빛이 반짝이며 깨지지 않도록
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  texture(0, bg, true);
  texture(1, depthImg, false);
  gl.uniform1i(gl.getUniformLocation(prog, 'img'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'depth'), 1);
  gl.uniform1f(gl.getUniformLocation(prog, 'focus'), FOCUS);
  const uOff = gl.getUniformLocation(prog, 'off');

  /* 마커도 자기 자리의 깊이만큼 같이 움직여 건물에 붙어 있게: 깊이 지도를 작게 읽어 둠 */
  const DW = 320, DH = 180;
  const dc = document.createElement('canvas'); dc.width = DW; dc.height = DH;
  const dctx = dc.getContext('2d', { willReadFrequently: true });
  dctx.drawImage(depthImg, 0, 0, DW, DH);
  const dpx = dctx.getImageData(0, 0, DW, DH).data;
  const depthAt = (x, y) => dpx[(Math.min(DH - 1, Math.round(y * (DH - 1))) * DW + Math.min(DW - 1, Math.round(x * (DW - 1)))) * 4] / 255;
  const markers = [...photo.parentElement.querySelectorAll('.marker')].map(el => ({
    el, d: depthAt(parseFloat(el.style.left) / 100, parseFloat(el.style.top) / 100)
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
    // 화면 방향: 커서를 오른쪽으로 옮기면 카메라도 오른쪽으로 → 가까운 건물은 왼쪽으로 흐름
    gl.uniform2f(uOff, -cx * MAX / w, cy * MAX / h);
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
