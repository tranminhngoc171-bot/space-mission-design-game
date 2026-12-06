/* ============================================================
   atmosphere.js
   Lớp khí quyển thị giác nhẹ toàn màn hình cho ABANDONN.
   - Bơm css/atmosphere.css idempotent qua import.meta.url.
   - Tự nhận diện màn hiện tại (Căn cứ / Phase 2 / Menu) theo chu kỳ
     có tiết lưu và MutationObserver nhẹ.
   - Dừng hẳn vòng RAF khi không ở màn có canvas (Menu / Idle / Overlay).
   - Cấp phát trước toàn bộ hạt và cache gradient/sprite lên canvas ẩn
     để không tạo đối tượng hay chuỗi màu mỗi khung hình.
   - Tiết lưu 30 fps trên thiết bị ít nhân (hardwareConcurrency <= 4)
     hoặc thiết bị di động; chống dội khi đổi cỡ màn hình.
   - Hỗ trợ chế độ bão bụi (dust storm) qua data-storm / .is-storm.
   - Tôn trọng html.motion-off, html[data-quality="low"],
     prefers-reduced-motion: reduce và document.hidden.
   - Không chặn chuột (pointer-events: none), không làm dịch bố cục.
   ============================================================ */

const CSS_ID = 'atmo-css';
const CSS_HREF = new URL('./css/atmosphere.css', import.meta.url).href;

const CONTEXT_CHECK_MS = 350;
const OBSERVER_DEBOUNCE_MS = 180;
const RESIZE_DEBOUNCE_MS = 160;
const MAX_DPR = 1.5;
const MOBILE_BREAKPOINT = 768;
const FPS_30_MIN_MS = 1000 / 30 - 2;

const DUST_COUNT_DESKTOP = 36;
const DUST_COUNT_MOBILE = 18;
const DUST_COUNT_STORM_DESKTOP = 64;
const DUST_COUNT_STORM_MOBILE = 32;
const DUST_POOL_MAX = DUST_COUNT_STORM_DESKTOP;
const STAR_COUNT = 48;

const IDLE_OVERLAY_SELECTOR = [
  '.intro-overlay',
  '.prologue-root',
  '.story-screen',
  '.story-root',
  '.comms-host',
  '.beacon-root',
  '.intermission-root',
  '.te-root',
  '.te-sum',
  '.ending-root',
  '.flight-host',
].join(', ');

let initialized = false;
let canvas = null;
let ctx = null;
let vignette = null;

let width = 0;
let height = 0;
let dpr = 1;
let isLowPower = false;

let mode = 'idle'; // 'base' | 'phase2' | 'menu' | 'idle'
let isNight = false;
let isStorm = false;
let nightBlend = 0; // 0 = ngày Sao Hỏa ấm, 1 = đêm không gian lạnh
let stormBlend = 0; // 0 = bình thường, 1 = bão bụi

let rafId = 0;
let lastFrameMs = 0;
let lastContextCheckMs = 0;
let elapsed = 0;

let activeDustCount = DUST_COUNT_DESKTOP;
const dustParticles = [];
const stars = [];

/* Đối tượng dùng lại để không cấp phát trong tick */
const ctxState = { mode: 'idle', night: false, storm: false };

/* Cache sprite và gradient trên canvas ẩn */
let spritesReady = false;
const dustDaySprites = [null, null];
const dustNightSprites = [null, null];
const dustStormSprites = [null, null];
const starDotSprites = [null, null, null];
const starGlintSprites = [null, null, null];

let backdropW = 0;
let backdropH = 0;
let baseDayBackdrop = null;
let baseNightBackdrop = null;
let baseStormHaze = null;
let phase2Backdrop = null;

let reducedMotionQuery = null;
let coarsePointerQuery = null;
let bodyObserver = null;
let rootObserver = null;
let observerTimer = 0;
let resizeTimer = 0;

/* ---------- tiện ích ---------- */

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return v < min ? min : (v > max ? max : v);
}

function injectCss() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement('link');
  link.id = CSS_ID;
  link.rel = 'stylesheet';
  link.href = CSS_HREF;
  document.head.appendChild(link);
}

function isElVisible(el) {
  if (!el || !el.isConnected || el.hidden) return false;
  if (el.style.display === 'none' || el.style.visibility === 'hidden') return false;
  try {
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') {
      return false;
    }
  } catch {
    /* bỏ qua nếu trình duyệt không đọc được computed style */
  }
  return true;
}

function canAnimate() {
  if (typeof document === 'undefined') return false;
  if (document.hidden) return false;
  const root = document.documentElement;
  if (!root) return false;
  if (root.classList.contains('motion-off')) return false;
  if (root.dataset.quality === 'low') return false;
  if (root.dataset.motion === 'off') return false;
  if (reducedMotionQuery && reducedMotionQuery.matches) return false;
  return true;
}

function checkLowPower() {
  try {
    const cores = navigator.hardwareConcurrency;
    if (typeof cores === 'number' && cores > 0 && cores <= 4) return true;
  } catch { /* ignore */ }
  if (width > 0 && width <= MOBILE_BREAKPOINT) return true;
  try {
    if (coarsePointerQuery && coarsePointerQuery.matches) return true;
    if (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')) {
      return true;
    }
  } catch { /* ignore */ }
  return false;
}

/* ---------- phát hiện ngữ cảnh màn hình ---------- */

function detectContext() {
  ctxState.mode = 'idle';
  ctxState.night = false;
  ctxState.storm = false;

  if (typeof document === 'undefined') return ctxState;

  const overlays = document.querySelectorAll(IDLE_OVERLAY_SELECTOR);
  for (let i = 0; i < overlays.length; i += 1) {
    if (isElVisible(overlays[i])) {
      return ctxState;
    }
  }

  const p2 = document.querySelector('.p2-root');
  if (p2 && isElVisible(p2)) {
    ctxState.mode = 'phase2';
    return ctxState;
  }

  const base = document.querySelector('.base-host');
  if (base && isElVisible(base)) {
    ctxState.mode = 'base';
    ctxState.night = Boolean(
      document.querySelector('.hud2[data-night="1"]') ||
      document.querySelector('.base-screen.is-night')
    );
    ctxState.storm = Boolean(
      document.documentElement.dataset.storm === '1' ||
      document.querySelector('.hud2[data-storm="1"], .hud2.is-storm') ||
      document.querySelector('.base-screen.is-storm, .base-screen[data-storm="1"]') ||
      document.querySelector('.base-host.is-storm, .base-host[data-storm="1"]') ||
      document.querySelector('.bs-root[data-phase="storm"]')
    );
    return ctxState;
  }

  const boot = document.getElementById('boot');
  if (boot && isElVisible(boot)) {
    ctxState.mode = 'menu';
    return ctxState;
  }

  return ctxState;
}

function syncVignetteAttrs() {
  if (!vignette) return;
  if (vignette.dataset.mode !== mode) {
    vignette.dataset.mode = mode;
  }
  const nightAttr = isNight ? '1' : '0';
  if (vignette.dataset.night !== nightAttr) {
    vignette.dataset.night = nightAttr;
  }
  const stormAttr = isStorm ? '1' : '0';
  if (vignette.dataset.storm !== stormAttr) {
    vignette.dataset.storm = stormAttr;
  }
}

/* ---------- cấp phát trước hạt & sprite trên canvas ẩn ---------- */

function makeDustParticle(randomX = true) {
  const depth = Math.random(); // 0 = xa, 1 = gần
  return {
    x: randomX ? Math.random() : -0.04,
    y: Math.random(),
    depth,
    r: lerp(0.9, 2.7, depth),
    vx: lerp(0.0045, 0.014, depth) * rand(0.75, 1.25),
    vy: rand(-0.0025, 0.0018),
    amp: lerp(0.003, 0.011, depth),
    freq: rand(0.35, 0.95),
    phase: rand(0, Math.PI * 2),
    alpha: lerp(0.14, 0.40, depth) * rand(0.8, 1.15),
    variant: Math.random() < 0.5 ? 0 : 1,
    hasHalo: depth > 0.45,
  };
}

function initPools() {
  if (dustParticles.length === 0) {
    for (let i = 0; i < DUST_POOL_MAX; i += 1) {
      dustParticles.push(makeDustParticle(true));
    }
  }
  if (stars.length === 0) {
    for (let i = 0; i < STAR_COUNT; i += 1) {
      const tier = Math.random();
      const paletteRoll = Math.random();
      let paletteIdx = 0;
      if (paletteRoll > 0.62 && paletteRoll <= 0.9) {
        paletteIdx = 1;
      } else if (paletteRoll > 0.9) {
        paletteIdx = 2;
      }
      const r = lerp(0.55, 1.55, tier * tier);
      stars.push({
        x: Math.random(),
        y: Math.random(),
        r,
        vx: -lerp(0.0006, 0.0024, tier),
        vy: lerp(0.0002, 0.0009, tier),
        baseAlpha: lerp(0.18, 0.68, tier),
        twinkleSpeed: rand(0.6, 2.1),
        phase: rand(0, Math.PI * 2),
        paletteIdx,
        canGlint: r > 1.22,
      });
    }
  }
}

function updateActiveDustCount() {
  const mobile = width <= MOBILE_BREAKPOINT;
  if (isStorm) {
    activeDustCount = mobile ? DUST_COUNT_STORM_MOBILE : DUST_COUNT_STORM_DESKTOP;
  } else {
    activeDustCount = mobile ? DUST_COUNT_MOBILE : DUST_COUNT_DESKTOP;
  }
}

function makeOffscreen(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

function buildDustSprite(r, g, b) {
  const size = 32;
  const half = size * 0.5;
  const c = makeOffscreen(size, size);
  const gctx = c.getContext('2d');
  if (!gctx) return c;

  const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
  grad.addColorStop(0.32, `rgba(${r}, ${g}, ${b}, 0.85)`);
  grad.addColorStop(0.50, `rgba(${r}, ${g}, ${b}, 0.24)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, size, size);
  return c;
}

function buildStarSprite(r, g, b, withGlint) {
  const size = withGlint ? 28 : 16;
  const half = size * 0.5;
  const c = makeOffscreen(size, size);
  const gctx = c.getContext('2d');
  if (!gctx) return c;

  const coreR = withGlint ? 4.2 : 4.5;
  const grad = gctx.createRadialGradient(half, half, 0, half, half, coreR);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
  grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.8)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  gctx.fillStyle = grad;
  gctx.beginPath();
  gctx.arc(half, half, coreR, 0, Math.PI * 2);
  gctx.fill();

  if (withGlint) {
    const arm = 12;
    const hGrad = gctx.createLinearGradient(half - arm, half, half + arm, half);
    hGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    hGrad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.48)`);
    hGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    gctx.strokeStyle = hGrad;
    gctx.lineWidth = 1.2;
    gctx.beginPath();
    gctx.moveTo(half - arm, half);
    gctx.lineTo(half + arm, half);
    gctx.stroke();

    const vGrad = gctx.createLinearGradient(half, half - arm, half, half + arm);
    vGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    vGrad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.48)`);
    vGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    gctx.strokeStyle = vGrad;
    gctx.beginPath();
    gctx.moveTo(half, half - arm);
    gctx.lineTo(half, half + arm);
    gctx.stroke();
  }

  return c;
}

function ensureSprites() {
  if (spritesReady) return;
  spritesReady = true;

  dustDaySprites[0] = buildDustSprite(222, 146, 78);
  dustDaySprites[1] = buildDustSprite(242, 188, 112);

  dustNightSprites[0] = buildDustSprite(104, 172, 218);
  dustNightSprites[1] = buildDustSprite(152, 218, 236);

  dustStormSprites[0] = buildDustSprite(232, 118, 52);
  dustStormSprites[1] = buildDustSprite(246, 158, 84);

  const starPalettes = [
    [234, 241, 248],
    [145, 218, 236],
    [236, 198, 138],
  ];
  for (let i = 0; i < 3; i += 1) {
    const [r, g, b] = starPalettes[i];
    starDotSprites[i] = buildStarSprite(r, g, b, false);
    starGlintSprites[i] = buildStarSprite(r, g, b, true);
  }
}

function invalidateBackdrops() {
  backdropW = 0;
  backdropH = 0;
  baseDayBackdrop = null;
  baseNightBackdrop = null;
  baseStormHaze = null;
  phase2Backdrop = null;
}

function buildBaseGlowCanvas(bw, bh, r, g, b, maxAlpha) {
  const c = makeOffscreen(bw, bh);
  const gctx = c.getContext('2d');
  if (!gctx) return c;

  const gx = bw * 0.92;
  const gy = -bh * 0.06;
  const gradRadius = Math.max(bw, bh) * 0.62;
  const sunGrad = gctx.createRadialGradient(gx, gy, 0, gx, gy, gradRadius);
  sunGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${maxAlpha})`);
  sunGrad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${(maxAlpha * 0.36).toFixed(4)})`);
  sunGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  gctx.fillStyle = sunGrad;
  gctx.fillRect(0, 0, bw, bh);

  const beamGrad = gctx.createLinearGradient(bw * 0.96, 0, bw * 0.38, bh * 0.72);
  beamGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(maxAlpha * 0.55).toFixed(4)})`);
  beamGrad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(maxAlpha * 0.14).toFixed(4)})`);
  beamGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  gctx.fillStyle = beamGrad;
  gctx.beginPath();
  gctx.moveTo(bw * 0.78, 0);
  gctx.lineTo(bw, 0);
  gctx.lineTo(bw, bh * 0.28);
  gctx.lineTo(bw * 0.44, bh * 0.78);
  gctx.lineTo(bw * 0.28, bh * 0.62);
  gctx.closePath();
  gctx.fill();

  return c;
}

function buildStormHazeCanvas(bw, bh) {
  const c = makeOffscreen(bw, bh);
  const gctx = c.getContext('2d');
  if (!gctx) return c;

  // Sương cam mịn phủ nhẹ theo hướng gió bão
  const sideHaze = gctx.createLinearGradient(0, bh * 0.15, bw, bh * 0.85);
  sideHaze.addColorStop(0, 'rgba(218, 102, 46, 0.10)');
  sideHaze.addColorStop(0.48, 'rgba(232, 134, 61, 0.05)');
  sideHaze.addColorStop(1, 'rgba(186, 76, 36, 0.12)');
  gctx.fillStyle = sideHaze;
  gctx.fillRect(0, 0, bw, bh);

  const glow = gctx.createRadialGradient(bw * 0.82, bh * 0.22, 0, bw * 0.82, bh * 0.22, Math.max(bw, bh) * 0.78);
  glow.addColorStop(0, 'rgba(236, 138, 62, 0.11)');
  glow.addColorStop(0.55, 'rgba(210, 96, 44, 0.05)');
  glow.addColorStop(1, 'rgba(180, 72, 32, 0)');
  gctx.fillStyle = glow;
  gctx.fillRect(0, 0, bw, bh);

  return c;
}

function buildPhase2BackdropCanvas(bw, bh) {
  const c = makeOffscreen(bw, bh);
  const gctx = c.getContext('2d');
  if (!gctx) return c;

  const cx = bw * 0.5;
  const cy = bh * 1.42;
  const rad = Math.max(bw * 0.85, bh * 0.92);

  const limbGrad = gctx.createRadialGradient(cx, cy, rad * 0.55, cx, cy, rad);
  limbGrad.addColorStop(0, 'rgba(79, 184, 201, 0)');
  limbGrad.addColorStop(0.76, 'rgba(79, 184, 201, 0.045)');
  limbGrad.addColorStop(0.92, 'rgba(110, 168, 229, 0.032)');
  limbGrad.addColorStop(1, 'rgba(7, 9, 13, 0)');
  gctx.fillStyle = limbGrad;
  gctx.fillRect(0, 0, bw, bh);

  gctx.strokeStyle = 'rgba(79, 184, 201, 0.085)';
  gctx.lineWidth = 0.75;
  gctx.beginPath();
  gctx.arc(cx, cy, rad * 0.82, Math.PI * 1.28, Math.PI * 1.72);
  gctx.stroke();

  return c;
}

function ensureBackdropSize() {
  const targetW = Math.max(1, Math.ceil(width * 0.5));
  const targetH = Math.max(1, Math.ceil(height * 0.5));
  if (backdropW !== targetW || backdropH !== targetH) {
    invalidateBackdrops();
    backdropW = targetW;
    backdropH = targetH;
  }
}

function ensureBaseBackdrops() {
  ensureBackdropSize();
  if (!baseDayBackdrop) {
    baseDayBackdrop = buildBaseGlowCanvas(backdropW, backdropH, 232, 163, 61, 0.075);
  }
  if (!baseNightBackdrop) {
    baseNightBackdrop = buildBaseGlowCanvas(backdropW, backdropH, 79, 184, 201, 0.062);
  }
  if (stormBlend > 0.005 && !baseStormHaze) {
    baseStormHaze = buildStormHazeCanvas(backdropW, backdropH);
  }
}

function ensurePhase2Backdrop() {
  ensureBackdropSize();
  if (!phase2Backdrop) {
    phase2Backdrop = buildPhase2BackdropCanvas(backdropW, backdropH);
  }
}

/* ---------- kích thước canvas ---------- */

function resizeCanvas() {
  if (!canvas || !ctx) return;
  dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  width = Math.max(1, window.innerWidth || 1);
  height = Math.max(1, window.innerHeight || 1);
  isLowPower = checkLowPower();
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  invalidateBackdrops();
  updateActiveDustCount();
}

function onResize() {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    resizeTimer = 0;
    resizeCanvas();
  }, RESIZE_DEBOUNCE_MS);
}

function clearCanvas() {
  if (!ctx || !canvas) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

/* ---------- vẽ màn Căn cứ (Hab / Mars) ---------- */

function drawBaseAtmosphere(dt) {
  const targetNight = isNight ? 1 : 0;
  nightBlend += (targetNight - nightBlend) * Math.min(1, dt * 1.6);

  const targetStorm = isStorm ? 1 : 0;
  stormBlend += (targetStorm - stormBlend) * Math.min(1, dt * 1.8);

  ensureSprites();
  ensureBaseBackdrops();

  // 1. Vệt sáng thể tích dịu từ góc trên phải (cache sẵn trên canvas ẩn)
  const breathe = 0.88 + 0.12 * Math.sin(elapsed * 0.38);
  if (nightBlend < 0.995 && baseDayBackdrop) {
    ctx.globalAlpha = breathe * (1 - nightBlend);
    ctx.drawImage(baseDayBackdrop, 0, 0, width, height);
  }
  if (nightBlend > 0.005 && baseNightBackdrop) {
    ctx.globalAlpha = breathe * nightBlend;
    ctx.drawImage(baseNightBackdrop, 0, 0, width, height);
  }

  // Lớp sương cam mịn khi đang bão bụi
  if (stormBlend > 0.005 && baseStormHaze) {
    const stormPulse = 0.84 + 0.16 * Math.sin(elapsed * 0.72);
    ctx.globalAlpha = stormBlend * stormPulse;
    ctx.drawImage(baseStormHaze, 0, 0, width, height);
  }

  // 2. Hạt bụi Sao Hỏa bay dịu (tăng số lượng & tốc độ khi bão)
  const speedMul = 1 + stormBlend * 1.45;
  const ampMul = 1 + stormBlend * 0.45;
  const count = activeDustCount;
  const stormWeight = stormBlend * (1 - nightBlend * 0.45);
  const normalWeight = 1 - stormWeight;

  for (let i = 0; i < count; i += 1) {
    const p = dustParticles[i];
    p.x += p.vx * speedMul * dt;
    p.y += (p.vy * speedMul + Math.sin(elapsed * p.freq + p.phase) * p.amp * ampMul) * dt;

    if (p.x > 1.04) {
      p.x = -0.04;
      p.y = Math.random();
    } else if (p.x < -0.06) {
      p.x = 1.03;
    }
    if (p.y > 1.04) p.y = -0.03;
    if (p.y < -0.04) p.y = 1.03;

    const edgeX = Math.min(p.x / 0.08, (1 - p.x) / 0.08, 1);
    const edgeY = Math.min(p.y / 0.08, (1 - p.y) / 0.08, 1);
    const edgeFade = clamp(Math.min(edgeX, edgeY), 0, 1);
    const alpha = p.alpha * edgeFade * (0.85 + 0.15 * Math.sin(elapsed * 0.9 + p.phase));
    if (alpha <= 0.005) continue;

    const px = p.x * width;
    const py = p.y * height;
    const drawRadius = p.hasHalo ? p.r * 2.3 : p.r * 1.45;
    const drawSize = drawRadius * 2;
    const dx = px - drawRadius;
    const dy = py - drawRadius;
    const v = p.variant;

    if (normalWeight > 0.01) {
      if (nightBlend < 0.995) {
        ctx.globalAlpha = alpha * normalWeight * (1 - nightBlend);
        ctx.drawImage(dustDaySprites[v], dx, dy, drawSize, drawSize);
      }
      if (nightBlend > 0.005) {
        ctx.globalAlpha = alpha * normalWeight * nightBlend;
        ctx.drawImage(dustNightSprites[v], dx, dy, drawSize, drawSize);
      }
    }
    if (stormWeight > 0.01) {
      ctx.globalAlpha = Math.min(1, alpha * 1.15) * stormWeight;
      ctx.drawImage(dustStormSprites[v], dx, dy, drawSize, drawSize);
    }
  }

  ctx.globalAlpha = 1;
}

/* ---------- vẽ màn Phase 2 (Không gian sâu & radar quỹ đạo) ---------- */

function drawPhase2Atmosphere(dt) {
  ensureSprites();
  ensurePhase2Backdrop();

  // 1. Ánh chân trời quỹ đạo mờ + vòng cung radar tĩnh (cache sẵn trên canvas ẩn)
  const horizonPulse = 0.85 + 0.15 * Math.sin(elapsed * 0.42);
  if (phase2Backdrop) {
    ctx.globalAlpha = horizonPulse;
    ctx.drawImage(phase2Backdrop, 0, 0, width, height);
  }

  // Vệt quét radar chậm dọc chân trời (1 path, không tạo chuỗi màu)
  const cx = width * 0.5;
  const cy = height * 1.42;
  const rad = Math.max(width * 0.85, height * 0.92);
  const sweepAngle = Math.PI * 1.5 + Math.sin(elapsed * 0.28) * 0.19;
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(79, 184, 201, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, rad * 0.82, sweepAngle - 0.045, sweepAngle + 0.045);
  ctx.stroke();

  // 2. Trường sao 48 điểm nhấp nháy trôi chậm theo quỹ đạo (sprite cache sẵn)
  for (let i = 0; i < stars.length; i += 1) {
    const s = stars[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;

    if (s.x < -0.02) s.x = 1.02;
    if (s.y > 1.02) s.y = -0.02;

    const twinkle = 0.55 + 0.45 * Math.sin(elapsed * s.twinkleSpeed + s.phase);
    const alpha = s.baseAlpha * twinkle;
    if (alpha <= 0.01) continue;

    const sx = s.x * width;
    const sy = s.y * height;
    const useGlint = s.canGlint && twinkle > 0.86;
    const sprite = useGlint ? starGlintSprites[s.paletteIdx] : starDotSprites[s.paletteIdx];
    const drawHalf = useGlint ? s.r * 4.5 : s.r * 2.2;
    const drawSize = drawHalf * 2;

    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, sx - drawHalf, sy - drawHalf, drawSize, drawSize);
  }

  ctx.globalAlpha = 1;
}

/* ---------- vòng lặp khung hình ---------- */

function shouldRunCanvas() {
  return canAnimate() && (mode === 'base' || mode === 'phase2');
}

function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  clearCanvas();
}

function tick(now) {
  rafId = 0;
  if (!shouldRunCanvas()) {
    clearCanvas();
    return;
  }

  if (now - lastContextCheckMs >= CONTEXT_CHECK_MS) {
    lastContextCheckMs = now;
    const next = detectContext();
    if (next.mode !== mode || next.night !== isNight || next.storm !== isStorm) {
      mode = next.mode;
      isNight = next.night;
      isStorm = next.storm;
      updateActiveDustCount();
      syncVignetteAttrs();
      if (!shouldRunCanvas()) {
        clearCanvas();
        return;
      }
    }
  }

  // Tiết lưu 30 fps trên máy yếu (<= 4 luồng) hoặc thiết bị di động
  if (isLowPower && lastFrameMs && (now - lastFrameMs) < FPS_30_MIN_MS) {
    rafId = requestAnimationFrame(tick);
    return;
  }

  const dt = lastFrameMs ? Math.min((now - lastFrameMs) / 1000, 0.08) : 0.016;
  lastFrameMs = now;
  elapsed += dt;

  ctx.clearRect(0, 0, width, height);

  if (mode === 'base') {
    drawBaseAtmosphere(dt);
  } else if (mode === 'phase2') {
    drawPhase2Atmosphere(dt);
  }

  rafId = requestAnimationFrame(tick);
}

function startLoop() {
  if (rafId) return;
  if (!shouldRunCanvas()) {
    clearCanvas();
    return;
  }
  lastFrameMs = performance.now();
  lastContextCheckMs = lastFrameMs;
  rafId = requestAnimationFrame(tick);
}

function refreshState() {
  const next = detectContext();
  const modeChanged = next.mode !== mode;
  mode = next.mode;
  isNight = next.night;
  isStorm = next.storm;
  if (modeChanged && mode === 'base') {
    nightBlend = isNight ? 1 : 0;
    stormBlend = isStorm ? 1 : 0;
  }
  updateActiveDustCount();
  syncVignetteAttrs();

  if (shouldRunCanvas()) {
    startLoop();
  } else {
    stopLoop();
  }
}

function scheduleRefresh() {
  if (observerTimer) return;
  observerTimer = window.setTimeout(() => {
    observerTimer = 0;
    refreshState();
  }, OBSERVER_DEBOUNCE_MS);
}

/* ---------- gắn DOM & sự kiện ---------- */

function mountElements() {
  if (!document.body) return;

  vignette = document.querySelector('.atmo-vignette');
  if (!vignette) {
    vignette = document.createElement('div');
    vignette.className = 'atmo-vignette';
    vignette.setAttribute('aria-hidden', 'true');
    vignette.innerHTML =
      '<span class="atmo-corner atmo-tl"></span>' +
      '<span class="atmo-corner atmo-tr"></span>' +
      '<span class="atmo-corner atmo-bl"></span>' +
      '<span class="atmo-corner atmo-br"></span>';
    document.body.appendChild(vignette);
  }

  canvas = document.querySelector('.atmo-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'atmo-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
  }

  ctx = canvas.getContext('2d', { alpha: true });
  initPools();
  resizeCanvas();
}

function bindListeners() {
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('smdg:motion-change', refreshState);
  document.addEventListener('smdg:motion-change', refreshState);
  document.addEventListener('visibilitychange', refreshState);

  if (window.matchMedia) {
    reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', refreshState);
    } else if (typeof reducedMotionQuery.addListener === 'function') {
      reducedMotionQuery.addListener(refreshState);
    }

    coarsePointerQuery = window.matchMedia('(pointer: coarse)');
    if (typeof coarsePointerQuery.addEventListener === 'function') {
      coarsePointerQuery.addEventListener('change', resizeCanvas);
    } else if (typeof coarsePointerQuery.addListener === 'function') {
      coarsePointerQuery.addListener(resizeCanvas);
    }
  }

  if (typeof MutationObserver !== 'undefined') {
    rootObserver = new MutationObserver(refreshState);
    rootObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-quality', 'data-motion', 'data-storm'],
    });

    if (document.body) {
      bodyObserver = new MutationObserver(scheduleRefresh);
      bodyObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'style', 'class', 'data-night', 'data-storm', 'data-phase'],
      });
    }
  }
}

export function initAtmosphere() {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;
  injectCss();

  const start = () => {
    mountElements();
    bindListeners();
    refreshState();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}

export function destroyAtmosphere() {
  if (!initialized) return;
  initialized = false;
  stopLoop();

  if (observerTimer) {
    clearTimeout(observerTimer);
    observerTimer = 0;
  }
  if (resizeTimer) {
    clearTimeout(resizeTimer);
    resizeTimer = 0;
  }
  window.removeEventListener('resize', onResize);
  window.removeEventListener('smdg:motion-change', refreshState);
  document.removeEventListener('smdg:motion-change', refreshState);
  document.removeEventListener('visibilitychange', refreshState);

  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.removeEventListener === 'function') {
      reducedMotionQuery.removeEventListener('change', refreshState);
    } else if (typeof reducedMotionQuery.removeListener === 'function') {
      reducedMotionQuery.removeListener(refreshState);
    }
    reducedMotionQuery = null;
  }

  if (coarsePointerQuery) {
    if (typeof coarsePointerQuery.removeEventListener === 'function') {
      coarsePointerQuery.removeEventListener('change', resizeCanvas);
    } else if (typeof coarsePointerQuery.removeListener === 'function') {
      coarsePointerQuery.removeListener(resizeCanvas);
    }
    coarsePointerQuery = null;
  }

  if (rootObserver) {
    rootObserver.disconnect();
    rootObserver = null;
  }
  if (bodyObserver) {
    bodyObserver.disconnect();
    bodyObserver = null;
  }
  if (canvas) {
    canvas.remove();
    canvas = null;
  }
  if (vignette) {
    vignette.remove();
    vignette = null;
  }
  invalidateBackdrops();
  ctx = null;
}

initAtmosphere();
