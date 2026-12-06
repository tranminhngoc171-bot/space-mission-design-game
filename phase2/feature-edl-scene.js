/* ============================================================
   feature-edl-scene.js
   Real-time HTML5 Canvas spaceflight & Mars EDL ("7 Minutes
   of Terror") visual viewport for ABANDONN Phase 2 Step 4.

   Exports:
     mountEdlScene(container) -> {
       setState({ phase, progress, edlStage, velocity, altitude }),
       destroy()
     }

   Zero dependencies. Respects document.hidden, html.motion-off,
   and prefers-reduced-motion: reduce. Caps DPR at 1.5.
   ============================================================ */

import { getLang, onLangChange } from '../i18n.js';

const BASE = new URL('.', import.meta.url).href;

let cssInjected = false;
function injectCss() {
  if (cssInjected) return;
  cssInjected = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = BASE + 'css-edl-scene.css';
  link.dataset.featureCss = 'edl-scene';
  document.head.appendChild(link);
}

const LABELS = {
  vi: {
    cruise: 'BAY HÀNH TRÌNH // QUỸ ĐẠO HOHMANN',
    command: 'TRUYỀN LỆNH // SÓNG VÔ TUYẾN',
    edl1: 'EDL // XUYÊN KHÍ QUYỂN PLASMA',
    edl2: 'EDL // BUNG DÙ SIÊU ÂM',
    edl3: 'EDL // ĐỘNG CƠ HÃM & CHẠM ĐẤT',
    summary: 'BỀ MẶT SAO HỎA // ĐÃ HẠ CÁNH',
    vel: 'TỐC ĐỘ',
    alt: 'ĐỘ CAO',
    dist: 'TỚI SAO HỎA',
    live: 'QUANG HỌC · TRỰC TIẾP',
    staticCam: 'QUANG HỌC · KHUNG TĨNH',
    blackoutCam: 'MẤT SÓNG PLASMA · TỰ HÀNH',
    subCruise: 'TIẾN TRÌNH BAY',
    subCommand: 'KÍCH HOẠT ĐÈN HIỆU BÃI ĐÁP',
    subEdl: '7 PHÚT KINH HOÀNG · MỐC',
    subSummary: 'TÀU AN TOÀN TRÊN BỀ MẶT',
  },
  en: {
    cruise: 'CRUISE // HOHMANN TRANSFER',
    command: 'UPLINK // SIGNAL TRANSMISSION',
    edl1: 'EDL // ENTRY PLASMA',
    edl2: 'EDL // SUPERSONIC CHUTE',
    edl3: 'EDL // POWERED DESCENT',
    summary: 'MARS SURFACE // TOUCHDOWN',
    vel: 'VELOCITY',
    alt: 'ALTITUDE',
    dist: 'TO MARS',
    live: 'OPTICAL NAV · LIVE',
    staticCam: 'OPTICAL NAV · STATIC',
    blackoutCam: 'PLASMA BLACKOUT · AUTONOMOUS',
    subCruise: 'TRANSFER PROGRESS',
    subCommand: 'LANDING BEACON UPLINK',
    subEdl: '7 MIN OF TERROR · STAGE',
    subSummary: 'SPACECRAFT SECURE ON SURFACE',
  },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function fmtCompact(n, decimals = 0) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return v.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function normalizeStage(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return clamp(Math.round(val), 0, 3);
  }
  const s = String(val || '').toLowerCase();
  if (s === 'entry' || s === 'heatshield' || s === 'plasma') return 1;
  if (s === 'parachute' || s === 'chute') return 2;
  if (s === 'descent' || s === 'powered' || s === 'touchdown' || s === 'landed') return 3;
  return 1;
}

function isMotionAllowed() {
  try {
    if (document.hidden) return false;
    if (document.documentElement.classList.contains('motion-off')) return false;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
  } catch {
    return true;
  }
  return true;
}

/* Deterministic pseudo-random helper for crisp repeatable static frames */
function hash01(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function mountEdlScene(container) {
  if (!container) throw new Error('mountEdlScene requires a container element');
  injectCss();

  const root = document.createElement('div');
  root.className = 'edlsc';
  root.dataset.phase = 'cruise';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <canvas class="edlsc-canvas"></canvas>
    <div class="edlsc-hud">
      <div class="edlsc-row is-top">
        <div class="edlsc-mode">
          <span class="edlsc-dot"></span>
          <span data-hud="mode">CRUISE // HOHMANN TRANSFER</span>
        </div>
        <div class="edlsc-metrics">
          <div class="edlsc-stat is-vel">
            <span class="edlsc-stat-k" data-hud="velLabel">VEL</span>
            <span class="edlsc-stat-v" data-hud="velVal">24.1</span>
            <span class="edlsc-stat-u" data-hud="velUnit">km/s</span>
          </div>
          <div class="edlsc-stat is-alt">
            <span class="edlsc-stat-k" data-hud="altLabel">TO MARS</span>
            <span class="edlsc-stat-v" data-hud="altVal">225.0</span>
            <span class="edlsc-stat-u" data-hud="altUnit">M km</span>
          </div>
        </div>
      </div>
      <div class="edlsc-row is-bottom">
        <div class="edlsc-subtag" data-hud="sub">TRANSFER PROGRESS <strong>0%</strong></div>
        <div class="edlsc-cam" data-hud="cam">OPTICAL NAV · LIVE</div>
      </div>
    </div>
  `;
  container.appendChild(root);

  const canvas = root.querySelector('.edlsc-canvas');
  const ctx = canvas.getContext('2d');
  const hud = {
    mode: root.querySelector('[data-hud="mode"]'),
    velLabel: root.querySelector('[data-hud="velLabel"]'),
    velVal: root.querySelector('[data-hud="velVal"]'),
    velUnit: root.querySelector('[data-hud="velUnit"]'),
    altLabel: root.querySelector('[data-hud="altLabel"]'),
    altVal: root.querySelector('[data-hud="altVal"]'),
    altUnit: root.querySelector('[data-hud="altUnit"]'),
    sub: root.querySelector('[data-hud="sub"]'),
    cam: root.querySelector('[data-hud="cam"]'),
  };

  /* ---------- state ---------- */

  const state = {
    phase: 'cruise',     /* 'cruise' | 'command' | 'edl' | 'summary' */
    progress: 0,         /* 0..1 */
    edlStage: 1,         /* 1=entry plasma, 2=parachute, 3=powered descent/touchdown */
    milestone: null,     /* optional 1..3 UI stage counter override */
    velocity: null,      /* km/s in cruise/command, km/h in edl */
    altitude: null,      /* km in cruise/command, meters in edl */
  };

  let width = 640;
  let height = 280;
  let dpr = 1;
  let destroyed = false;
  let blackoutActive = false;
  let rafId = 0;
  let roRaf = 0;
  let lastTs = 0;
  let simTime = 1.4;     /* non-zero initial phase for rich static frames */

  function setBlackout(nextActive) {
    const active = Boolean(nextActive);
    if (blackoutActive === active) return;
    blackoutActive = active;
    root.classList.toggle('is-blackout', active);
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('p2:edl-blackout', { detail: { active } }));
      }
    } catch {
      /* ignore */
    }
  }

  /* ---------- pre-allocated particle pools (zero GC churn) ---------- */

  const stars = Array.from({ length: 96 }, (_, i) => {
    const layer = i < 48 ? 0 : i < 80 ? 1 : 2;
    const tintRoll = hash01(i + 500);
    const color =
      tintRoll < 0.16 ? '#9fd8ec' :
      tintRoll < 0.28 ? '#f5d2a4' :
      '#dce7f4';
    return {
      x: hash01(i * 3 + 1),
      y: hash01(i * 3 + 2),
      r: layer === 0 ? 0.75 : layer === 1 ? 1.15 : 1.7,
      speed: layer === 0 ? 0.004 : layer === 1 ? 0.011 : 0.024,
      alpha: 0.22 + hash01(i * 3 + 7) * 0.65,
      twinkle: hash01(i * 3 + 11) * Math.PI * 2,
      color,
    };
  });

  const sparks = Array.from({ length: 56 }, (_, i) => ({
    u: hash01(i * 7 + 3),
    spread: (hash01(i * 7 + 5) - 0.5) * 2,
    speed: 0.75 + hash01(i * 7 + 9) * 1.15,
    len: 10 + hash01(i * 7 + 13) * 26,
    size: 0.9 + hash01(i * 7 + 17) * 1.7,
    hue: hash01(i * 7 + 19),
  }));

  const dustPuffs = Array.from({ length: 42 }, (_, i) => ({
    side: i % 2 === 0 ? -1 : 1,
    phase: hash01(i * 11 + 2),
    speed: 0.45 + hash01(i * 11 + 4) * 0.85,
    radius: 10 + hash01(i * 11 + 6) * 26,
    lift: 4 + hash01(i * 11 + 8) * 28,
    alpha: 0.25 + hash01(i * 11 + 10) * 0.42,
  }));

  const plumeParts = Array.from({ length: 24 }, (_, i) => ({
    u: hash01(i * 13 + 1),
    jitter: (hash01(i * 13 + 3) - 0.5) * 2,
    size: 1.2 + hash01(i * 13 + 5) * 2.4,
  }));

  /* ---------- HUD text updates ---------- */

  function updateHud() {
    const langKey = getLang() === 'en' ? 'en' : 'vi';
    const L = LABELS[langKey];
    const p = state.phase;
    const prog = clamp(state.progress, 0, 1);

    root.dataset.phase = p;

    let modeText = L.cruise;
    if (p === 'command') modeText = L.command;
    else if (p === 'summary') modeText = L.summary;
    else if (p === 'edl') {
      modeText = state.edlStage <= 1 ? L.edl1 : state.edlStage === 2 ? L.edl2 : L.edl3;
    }
    hud.mode.textContent = modeText;

    const inBlackout = p === 'edl' && state.edlStage <= 1;
    setBlackout(inBlackout);

    hud.velLabel.textContent = L.vel;
    hud.cam.textContent = inBlackout ? L.blackoutCam : (isMotionAllowed() ? L.live : L.staticCam);

    if (p === 'edl' || p === 'summary') {
      const vel = state.velocity != null ? state.velocity : (p === 'summary' ? 0 : 1500);
      const alt = state.altitude != null ? state.altitude : (p === 'summary' ? 0 : 12000);
      hud.velVal.textContent = fmtCompact(Math.max(0, vel), 0);
      hud.velUnit.textContent = 'km/h';
      hud.altLabel.textContent = L.alt;
      hud.altVal.textContent = fmtCompact(Math.max(0, alt), 0);
      hud.altUnit.textContent = 'm';
    } else {
      const vel = state.velocity != null ? state.velocity : (28.4 - prog * 6.2);
      const distKm = state.altitude != null ? state.altitude : Math.max(0.2, (1 - prog) * 225000000);
      hud.velVal.textContent = fmtCompact(Math.max(0, vel), 1);
      hud.velUnit.textContent = 'km/s';
      hud.altLabel.textContent = L.dist;
      if (distKm >= 1000000) {
        hud.altVal.textContent = fmtCompact(distKm / 1000000, 1);
        hud.altUnit.textContent = 'M km';
      } else {
        hud.altVal.textContent = fmtCompact(distKm, 0);
        hud.altUnit.textContent = 'km';
      }
    }

    if (p === 'cruise') {
      hud.sub.innerHTML = `${L.subCruise} <strong>${Math.round(prog * 100)}%</strong>`;
    } else if (p === 'command') {
      hud.sub.innerHTML = `${L.subCommand} <strong>${Math.round(prog * 100)}%</strong>`;
    } else if (p === 'edl') {
      const shownStage = state.milestone != null ? clamp(state.milestone, 1, 3) : clamp(state.edlStage, 1, 3);
      hud.sub.innerHTML = `${L.subEdl} <strong>${shownStage}/3</strong>`;
    } else {
      hud.sub.innerHTML = `<strong>${L.subSummary}</strong>`;
    }
  }

  /* ---------- Canvas sizing ---------- */

  function resize() {
    if (destroyed) return;
    const rect = root.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width || 640));
    const h = Math.max(200, Math.round(rect.height || Math.round(w * 7 / 16)));
    width = w;
    height = h;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderFrame(simTime);
  }

  /* ---------- Drawing: Cruise & Command Mode ---------- */

  function drawStarfield(w, h, t, driftScale) {
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const sx = ((s.x - t * s.speed * driftScale) % 1 + 1) % 1 * w;
      const sy = s.y * h;
      const tw = 0.72 + 0.28 * Math.sin(t * 2.1 + s.twinkle);
      ctx.globalAlpha = s.alpha * tw;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMarsSphere(cx, cy, r, t, showBeacon) {
    /* Outer ochre-orange atmospheric rim halo */
    const halo = ctx.createRadialGradient(cx - r * 0.14, cy - r * 0.1, r * 0.86, cx, cy, r * 1.42);
    halo.addColorStop(0, 'rgba(232, 145, 72, 0.42)');
    halo.addColorStop(0.45, 'rgba(217, 105, 79, 0.18)');
    halo.addColorStop(1, 'rgba(217, 105, 79, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.42, 0, Math.PI * 2);
    ctx.fill();

    /* Planet body clipped */
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    const bodyGrad = ctx.createRadialGradient(
      cx - r * 0.36, cy - r * 0.28, r * 0.08,
      cx + r * 0.1, cy + r * 0.1, r * 1.15
    );
    bodyGrad.addColorStop(0, '#eba16c');
    bodyGrad.addColorStop(0.32, '#c85f3e');
    bodyGrad.addColorStop(0.72, '#6d2a1b');
    bodyGrad.addColorStop(1, '#1d0b08');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    /* Subtle dark basaltic surface albedo bands */
    ctx.fillStyle = 'rgba(54, 18, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.15, cy - r * 0.08, r * 0.56, r * 0.16, -0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(72, 24, 15, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.12, cy + r * 0.26, r * 0.44, r * 0.14, 0.15, 0, Math.PI * 2);
    ctx.fill();

    /* Faint sunlit dust highlight */
    ctx.fillStyle = 'rgba(248, 198, 148, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.36, cy + r * 0.18, r * 0.32, r * 0.11, -0.18, 0, Math.PI * 2);
    ctx.fill();

    /* Subtle northern polar ice cap */
    const poleGrad = ctx.createRadialGradient(cx - r * 0.1, cy - r * 0.94, 0, cx - r * 0.1, cy - r * 0.94, r * 0.34);
    poleGrad.addColorStop(0, 'rgba(244, 236, 228, 0.58)');
    poleGrad.addColorStop(1, 'rgba(244, 236, 228, 0)');
    ctx.fillStyle = poleGrad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 0.5);

    /* Shaded night-side terminator */
    const termGrad = ctx.createLinearGradient(cx - r * 0.45, cy - r * 0.2, cx + r * 0.92, cy + r * 0.35);
    termGrad.addColorStop(0, 'rgba(7, 9, 13, 0)');
    termGrad.addColorStop(0.55, 'rgba(7, 9, 13, 0.28)');
    termGrad.addColorStop(0.84, 'rgba(7, 9, 13, 0.78)');
    termGrad.addColorStop(1, 'rgba(7, 9, 13, 0.94)');
    ctx.fillStyle = termGrad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    ctx.restore();

    /* Crisp sunlit atmospheric rim crescent on left limb */
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 198, 136, 0.55)';
    ctx.lineWidth = Math.max(1.2, r * 0.032);
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.5, Math.PI * 0.68, Math.PI * 1.42);
    ctx.stroke();
    ctx.restore();

    /* Landing beacon pulse during Command phase */
    if (showBeacon) {
      const bx = cx - r * 0.34;
      const by = cy + r * 0.14;
      const ringPhase = (t * 0.9) % 1;
      ctx.save();
      ctx.strokeStyle = `rgba(111, 191, 138, ${(1 - ringPhase) * 0.75})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx, by, 4 + ringPhase * 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#6fbf8a';
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawRescueSpacecraft(x, y, angle, t, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    /* Pulsing cyan/amber thruster plume behind aft nozzle */
    const pulse = 0.85 + 0.15 * Math.sin(t * 14);
    const plumeLen = (34 + 10 * Math.sin(t * 9.5)) * pulse;

    const outerGlow = ctx.createRadialGradient(-20, 0, 2, -26, 0, 32 * pulse);
    outerGlow.addColorStop(0, 'rgba(79, 184, 201, 0.55)');
    outerGlow.addColorStop(0.45, 'rgba(232, 163, 61, 0.25)');
    outerGlow.addColorStop(1, 'rgba(79, 184, 201, 0)');
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.arc(-24, 0, 32 * pulse, 0, Math.PI * 2);
    ctx.fill();

    /* Outer amber-cyan plume cone */
    const plumeGrad = ctx.createLinearGradient(-16, 0, -16 - plumeLen, 0);
    plumeGrad.addColorStop(0, 'rgba(234, 248, 255, 0.96)');
    plumeGrad.addColorStop(0.3, 'rgba(79, 184, 201, 0.88)');
    plumeGrad.addColorStop(0.7, 'rgba(232, 163, 61, 0.52)');
    plumeGrad.addColorStop(1, 'rgba(232, 163, 61, 0)');
    ctx.fillStyle = plumeGrad;
    ctx.beginPath();
    ctx.moveTo(-16, -4.5);
    ctx.lineTo(-16 - plumeLen, 0);
    ctx.lineTo(-16, 4.5);
    ctx.closePath();
    ctx.fill();

    /* Drifting ion exhaust particles */
    for (let i = 0; i < plumeParts.length; i++) {
      const p = plumeParts[i];
      const u = (p.u + t * 1.45) % 1;
      const px = -18 - u * 48;
      const py = p.jitter * (2 + u * 8);
      ctx.globalAlpha = (1 - u) * 0.65;
      ctx.fillStyle = u < 0.45 ? '#8be8f5' : '#e8a33d';
      ctx.beginPath();
      ctx.arc(px, py, p.size * (1 - u * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* Dual solar array wings */
    [-1, 1].forEach((dir) => {
      /* Strut */
      ctx.strokeStyle = '#7f93a8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4, dir * 5);
      ctx.lineTo(-4, dir * 27);
      ctx.stroke();

      /* Solar wing panel */
      const wingGrad = ctx.createLinearGradient(-12, dir * 9, 4, dir * 28);
      wingGrad.addColorStop(0, '#163848');
      wingGrad.addColorStop(0.5, '#266176');
      wingGrad.addColorStop(1, '#122c39');
      ctx.fillStyle = wingGrad;
      ctx.strokeStyle = 'rgba(79, 184, 201, 0.72)';
      ctx.lineWidth = 0.9;
      const wy = dir < 0 ? -28 : 9;
      ctx.beginPath();
      ctx.rect(-10, wy, 12, 19);
      ctx.fill();
      ctx.stroke();

      /* Photovoltaic cell grid lines */
      ctx.strokeStyle = 'rgba(232, 163, 61, 0.35)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(-4, wy);
      ctx.lineTo(-4, wy + 19);
      ctx.moveTo(-10, wy + 6.3);
      ctx.lineTo(2, wy + 6.3);
      ctx.moveTo(-10, wy + 12.6);
      ctx.lineTo(2, wy + 12.6);
      ctx.stroke();
    });

    /* Aft engine bell */
    ctx.fillStyle = '#5c6d80';
    ctx.beginPath();
    ctx.moveTo(-17, -4.2);
    ctx.lineTo(-12, -3.2);
    ctx.lineTo(-12, 3.2);
    ctx.lineTo(-17, 4.2);
    ctx.closePath();
    ctx.fill();

    /* Main cylindrical bus */
    const hullGrad = ctx.createLinearGradient(0, -6, 0, 6);
    hullGrad.addColorStop(0, '#eef4fa');
    hullGrad.addColorStop(0.45, '#b6c5d6');
    hullGrad.addColorStop(1, '#58697c');
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.roundRect(-12, -5.5, 20, 11, 2);
    ctx.fill();

    /* Gold thermal accent band */
    ctx.fillStyle = '#e8a33d';
    ctx.fillRect(-2, -5.5, 3, 11);

    /* Forward conical aeroshell / nosecap */
    const noseGrad = ctx.createLinearGradient(8, -5.5, 21, 5.5);
    noseGrad.addColorStop(0, '#dfe9f3');
    noseGrad.addColorStop(0.6, '#90a3b8');
    noseGrad.addColorStop(1, '#4a5a6c');
    ctx.fillStyle = noseGrad;
    ctx.beginPath();
    ctx.moveTo(8, -5.8);
    ctx.lineTo(20, -1.8);
    ctx.lineTo(22, 0);
    ctx.lineTo(20, 1.8);
    ctx.lineTo(8, 5.8);
    ctx.closePath();
    ctx.fill();

    /* High-gain comms dish */
    ctx.strokeStyle = '#cfe0f0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(3, -8.5, 4.2, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();

    ctx.restore();
  }

  function renderCruiseScene(w, h, t, isCommand) {
    const prog = clamp(state.progress, 0, 1);

    /* Deep space backdrop */
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#05080f');
    bg.addColorStop(0.55, '#090e18');
    bg.addColorStop(1, '#140c0c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    /* Subtle distant Sun warm glow on left edge */
    const sunGlow = ctx.createRadialGradient(0, h * 0.52, 0, 0, h * 0.52, w * 0.36);
    sunGlow.addColorStop(0, 'rgba(232, 163, 61, 0.14)');
    sunGlow.addColorStop(0.5, 'rgba(79, 184, 201, 0.05)');
    sunGlow.addColorStop(1, 'rgba(7, 9, 13, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, w, h);

    /* Parallax starfield */
    drawStarfield(w, h, t, isCommand ? 0.35 : 1.0);

    /* Glowing Mars sphere on right that grows with progress 0 -> 1 */
    const marsR = lerp(h * 0.14, h * 0.41, easeOutCubic(prog));
    const marsX = lerp(w * 0.86, w * 0.80, prog);
    const marsY = h * 0.52;
    drawMarsSphere(marsX, marsY, marsR, t, isCommand);

    /* Illuminated orbital trajectory arc (quadratic Bezier) */
    const p0x = w * 0.06;
    const p0y = h * 0.78;
    const cpx = w * 0.42;
    const cpy = h * 0.14;
    const p1x = marsX - marsR * 0.88;
    const p1y = marsY - marsR * 0.14;

    /* Faint remaining path */
    ctx.save();
    ctx.strokeStyle = 'rgba(79, 184, 201, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.quadraticCurveTo(cpx, cpy, p1x, p1y);
    ctx.stroke();
    ctx.setLineDash([]);

    /* Illuminated traversed arc */
    const craftU = clamp(0.08 + prog * 0.80, 0.08, 0.90);
    const steps = 36;
    const maxStep = Math.max(2, Math.round(steps * craftU));
    const arcGrad = ctx.createLinearGradient(p0x, p0y, p1x, p1y);
    arcGrad.addColorStop(0, 'rgba(79, 184, 201, 0.18)');
    arcGrad.addColorStop(0.65, 'rgba(79, 184, 201, 0.88)');
    arcGrad.addColorStop(1, 'rgba(232, 163, 61, 0.95)');

    ctx.strokeStyle = arcGrad;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = 'rgba(79, 184, 201, 0.55)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (let i = 0; i <= maxStep; i++) {
      const u = (i / steps);
      const bx = (1 - u) * (1 - u) * p0x + 2 * (1 - u) * u * cpx + u * u * p1x;
      const by = (1 - u) * (1 - u) * p0y + 2 * (1 - u) * u * cpy + u * u * p1y;
      if (i === 0) ctx.moveTo(bx, by);
      else ctx.lineTo(bx, by);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();

    /* Command mode: animated uplink radio wave pulses along remaining arc */
    if (isCommand) {
      for (let i = 0; i < 4; i++) {
        const waveU = lerp(craftU, 0.99, ((t * 0.55 + i * 0.25) % 1));
        const wx = (1 - waveU) * (1 - waveU) * p0x + 2 * (1 - waveU) * waveU * cpx + waveU * waveU * p1x;
        const wy = (1 - waveU) * (1 - waveU) * p0y + 2 * (1 - waveU) * waveU * cpy + waveU * waveU * p1y;
        const glow = ctx.createRadialGradient(wx, wy, 0, wx, wy, 14);
        glow.addColorStop(0, 'rgba(232, 163, 61, 0.92)');
        glow.addColorStop(0.5, 'rgba(79, 184, 201, 0.35)');
        glow.addColorStop(1, 'rgba(79, 184, 201, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(wx, wy, 14, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* Spacecraft position & tangent on Bezier curve */
    const u = craftU;
    const sx = (1 - u) * (1 - u) * p0x + 2 * (1 - u) * u * cpx + u * u * p1x;
    const sy = (1 - u) * (1 - u) * p0y + 2 * (1 - u) * u * cpy + u * u * p1y;
    const dx = 2 * (1 - u) * (cpx - p0x) + 2 * u * (p1x - cpx);
    const dy = 2 * (1 - u) * (cpy - p0y) + 2 * u * (p1y - cpy);
    const angle = Math.atan2(dy, dx);
    const craftScale = clamp(h / 250, 0.78, 1.18);

    drawRescueSpacecraft(sx, sy, angle, t, craftScale);
  }

  /* ---------- Drawing: EDL ("7 Minutes of Terror") & Summary Surface ---------- */

  function drawMarsHorizon(w, h, altNorm, t) {
    /* Sky gradient transitions from high-altitude space to dusty Martian atmosphere */
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#05060a');
    sky.addColorStop(lerp(0.28, 0.56, altNorm), '#120a09');
    sky.addColorStop(lerp(0.66, 0.84, altNorm), '#3b1910');
    sky.addColorStop(1, '#78341c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    /* High-altitude stars fade out near the dusty horizon */
    for (let i = 0; i < 48; i++) {
      const s = stars[i];
      const sy = s.y * h * lerp(0.45, 0.72, altNorm);
      const sx = s.x * w;
      const fade = clamp(1 - sy / (h * 0.72), 0, 1);
      ctx.globalAlpha = s.alpha * fade * 0.8;
      ctx.fillStyle = s.color;
      ctx.fillRect(sx, sy, s.r, s.r);
    }
    ctx.globalAlpha = 1;

    /* Curved dusty red Mars horizon rising as altitude drops */
    const horizonApexY = lerp(h * 0.76, h * 0.90, altNorm);
    const curveRadius = w * 1.45;
    const curveCenterY = horizonApexY + curveRadius;

    /* Atmospheric glow halo along the curved limb */
    ctx.save();
    ctx.strokeStyle = 'rgba(236, 140, 74, 0.52)';
    ctx.lineWidth = 14;
    ctx.filter = 'blur(6px)';
    ctx.beginPath();
    ctx.arc(w * 0.5, curveCenterY, curveRadius + 2, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
    ctx.filter = 'none';
    ctx.restore();

    /* Martian ground body */
    ctx.save();
    ctx.beginPath();
    ctx.arc(w * 0.5, curveCenterY, curveRadius, Math.PI * 1.1, Math.PI * 1.9);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();

    const groundGrad = ctx.createLinearGradient(0, horizonApexY, 0, h);
    groundGrad.addColorStop(0, '#8d3c22');
    groundGrad.addColorStop(0.28, '#582214');
    groundGrad.addColorStop(0.7, '#2d110a');
    groundGrad.addColorStop(1, '#140705');
    ctx.fillStyle = groundGrad;
    ctx.fill();

    /* Crisp sunlit horizon rim */
    ctx.strokeStyle = 'rgba(246, 178, 114, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(w * 0.5, curveCenterY, curveRadius, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    /* Subtle surface crater / ridge silhouettes */
    ctx.fillStyle = 'rgba(22, 8, 5, 0.32)';
    ctx.beginPath();
    ctx.ellipse(w * 0.24, horizonApexY + 28, w * 0.14, 10, -0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.78, horizonApexY + 34, w * 0.17, 12, 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* Pulsing green surface landing beacon */
    const bx = w * 0.66;
    const by = horizonApexY + 12;
    const pulse = 0.55 + 0.45 * Math.sin(t * 3.8);
    const beaconGlow = ctx.createRadialGradient(bx, by, 0, bx, by, 26);
    beaconGlow.addColorStop(0, `rgba(111, 191, 138, ${(0.55 * pulse).toFixed(3)})`);
    beaconGlow.addColorStop(1, 'rgba(111, 191, 138, 0)');
    ctx.fillStyle = beaconGlow;
    ctx.beginPath();
    ctx.arc(bx, by, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6fbf8a';
    ctx.fillRect(bx - 1.5, by - 9, 3, 10);

    return horizonApexY;
  }

  function drawCapsuleBody(x, y, tilt, scale, showLegs, hotShield) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);

    /* Landing legs when deployed */
    if (showLegs) {
      ctx.strokeStyle = '#9db0c4';
      ctx.lineWidth = 2;
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.moveTo(side * 10, 6);
        ctx.lineTo(side * 20, 18);
        ctx.stroke();
        /* Footpad */
        ctx.fillStyle = '#cfdbe8';
        ctx.fillRect(side * 20 - 3.5, 17, 7, 2.2);
      });
    }

    /* Main conical lander / aeroshell body */
    const hull = ctx.createLinearGradient(-15, -14, 15, 10);
    hull.addColorStop(0, '#eef4fa');
    hull.addColorStop(0.5, '#b6c5d6');
    hull.addColorStop(1, '#586a7e');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(-16, 6);
    ctx.lineTo(16, 6);
    ctx.lineTo(9, -13);
    ctx.lineTo(-9, -13);
    ctx.closePath();
    ctx.fill();

    /* Top parachute canister / apex cap */
    ctx.fillStyle = '#7b8fa3';
    ctx.beginPath();
    ctx.moveTo(-9, -13);
    ctx.lineTo(9, -13);
    ctx.lineTo(4, -19);
    ctx.lineTo(-4, -19);
    ctx.closePath();
    ctx.fill();

    /* Amber telemetry stripe */
    ctx.fillStyle = '#e8a33d';
    ctx.fillRect(-11, -3, 22, 2.5);

    /* Curved heatshield base */
    ctx.strokeStyle = hotShield ? '#fff4d6' : '#533b30';
    ctx.lineWidth = hotShield ? 3.4 : 2.6;
    ctx.beginPath();
    ctx.moveTo(-17, 6);
    ctx.quadraticCurveTo(0, 14, 17, 6);
    ctx.stroke();

    ctx.restore();
  }

  function drawPlasmaEntry(cx, cy, tilt, t, scale) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);

    const flick = 0.88 + 0.12 * Math.sin(t * 24);

    /* Wide atmospheric heating bloom */
    const bloom = ctx.createRadialGradient(0, 12, 4, 0, 12, 76 * flick);
    bloom.addColorStop(0, 'rgba(255, 248, 225, 0.82)');
    bloom.addColorStop(0.28, 'rgba(255, 152, 56, 0.56)');
    bloom.addColorStop(0.62, 'rgba(217, 82, 42, 0.22)');
    bloom.addColorStop(1, 'rgba(217, 82, 42, 0)');
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(0, 12, 76 * flick, 0, Math.PI * 2);
    ctx.fill();

    /* Incandescent bow shockwave cone wrapping the heatshield */
    const shockGrad = ctx.createLinearGradient(0, 22, 0, -56);
    shockGrad.addColorStop(0, 'rgba(255, 252, 238, 0.96)');
    shockGrad.addColorStop(0.28, 'rgba(255, 172, 68, 0.82)');
    shockGrad.addColorStop(0.65, 'rgba(224, 88, 38, 0.35)');
    shockGrad.addColorStop(1, 'rgba(217, 70, 32, 0)');
    ctx.strokeStyle = shockGrad;
    ctx.lineWidth = 6.5 * flick;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-36, -42);
    ctx.quadraticCurveTo(-24, 18, 0, 21);
    ctx.quadraticCurveTo(24, 18, 36, -42);
    ctx.stroke();

    /* Inner white-hot plasma arc */
    ctx.strokeStyle = 'rgba(255, 255, 246, 0.95)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.quadraticCurveTo(0, 19, 22, -4);
    ctx.stroke();

    /* Streaming spark & plasma ember particles shooting into wake */
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      const u = (sp.u + t * sp.speed * 1.45) % 1;
      const sx = sp.spread * (14 + u * 44);
      const sy = 14 - u * 115;
      const alpha = (1 - u) * 0.92;
      ctx.strokeStyle =
        sp.hue < 0.35
          ? `rgba(255, 250, 224, ${alpha.toFixed(2)})`
          : sp.hue < 0.75
            ? `rgba(255, 166, 66, ${alpha.toFixed(2)})`
            : `rgba(232, 92, 46, ${alpha.toFixed(2)})`;
      ctx.lineWidth = sp.size * (1 - u * 0.45);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - sp.spread * 5, sy + sp.len * (0.5 + u * 0.6));
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawSupersonicParachute(cx, cy, swayAngle, scale) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(swayAngle);
    ctx.scale(scale, scale);

    const canopyY = -74;
    const rx = 44;
    const ry = 24;

    /* Suspension riser lines */
    ctx.strokeStyle = 'rgba(226, 236, 246, 0.68)';
    ctx.lineWidth = 1.1;
    const lineXs = [-0.88, -0.52, -0.18, 0.18, 0.52, 0.88];
    for (let i = 0; i < lineXs.length; i++) {
      ctx.beginPath();
      ctx.moveTo(lineXs[i] * rx, canopyY + 2);
      ctx.lineTo(0, -18);
      ctx.stroke();
    }

    /* Striped supersonic chute canopy (alternating Mars red-orange & off-white gores) */
    const gores = 7;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, canopyY, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    for (let g = 0; g < gores; g++) {
      const x0 = -rx + (g / gores) * (rx * 2);
      const gw = (rx * 2) / gores + 0.8;
      ctx.fillStyle = g % 2 === 0 ? '#d95838' : '#efe7db';
      ctx.fillRect(x0, canopyY - ry - 2, gw, ry + 4);
    }

    /* Subtle annular vent band */
    ctx.fillStyle = 'rgba(18, 12, 10, 0.26)';
    ctx.fillRect(-rx, canopyY - ry * 0.42, rx * 2, 3.2);

    /* Canopy shading for 3D curvature */
    const shade = ctx.createLinearGradient(-rx, canopyY - ry, rx, canopyY);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    shade.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(1, 'rgba(15, 8, 6, 0.42)');
    ctx.fillStyle = shade;
    ctx.fillRect(-rx, canopyY - ry, rx * 2, ry + 2);
    ctx.restore();

    /* Crisp canopy outline */
    ctx.strokeStyle = 'rgba(66, 28, 18, 0.78)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, canopyY, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawRetroFlamesAndDust(cx, cy, groundY, flameStrength, dustStrength, t, scale) {
    /* Illuminated ground glow beneath retro-thrusters */
    if (flameStrength > 0.02) {
      const flick = 0.84 + 0.16 * Math.sin(t * 28);
      const glowR = (42 + 48 * flameStrength) * scale;
      const gGlow = ctx.createRadialGradient(cx, groundY + 2, 2, cx, groundY + 2, glowR);
      gGlow.addColorStop(0, `rgba(255, 214, 138, ${(0.45 * flameStrength * flick).toFixed(3)})`);
      gGlow.addColorStop(0.5, `rgba(232, 130, 56, ${(0.22 * flameStrength).toFixed(3)})`);
      gGlow.addColorStop(1, 'rgba(217, 105, 79, 0)');
      ctx.fillStyle = gGlow;
      ctx.beginPath();
      ctx.ellipse(cx, groundY + 4, glowR * 1.35, glowR * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      /* Twin retro-thruster exhaust flames */
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      [-10, 10].forEach((nx) => {
        const len = (24 + 44 * flameStrength) * flick;
        const fg = ctx.createLinearGradient(0, 8, 0, 8 + len);
        fg.addColorStop(0, 'rgba(255, 252, 236, 0.98)');
        fg.addColorStop(0.32, 'rgba(248, 182, 76, 0.90)');
        fg.addColorStop(0.7, 'rgba(217, 94, 52, 0.46)');
        fg.addColorStop(1, 'rgba(217, 94, 52, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(nx - 4.8, 7);
        ctx.lineTo(nx + 4.8, 7);
        ctx.lineTo(nx + 1.4, 7 + len);
        ctx.lineTo(nx - 1.4, 7 + len);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();
    }

    /* Billowing Martian dust cloud rolling outward across the surface */
    if (dustStrength > 0.01) {
      for (let i = 0; i < dustPuffs.length; i++) {
        const d = dustPuffs[i];
        const u = ((d.phase + t * d.speed * 0.42) % 1);
        const reach = (18 + u * (118 + d.radius * 2.2)) * dustStrength;
        const px = cx + d.side * reach;
        const py = groundY + 4 - Math.sin(u * Math.PI) * d.lift * dustStrength;
        const pr = d.radius * (0.55 + u * 1.05) * scale;
        const a = (1 - u) * d.alpha * dustStrength;
        if (a <= 0.01) continue;
        const dg = ctx.createRadialGradient(px, py, 0, px, py, pr);
        dg.addColorStop(0, `rgba(214, 134, 88, ${a.toFixed(3)})`);
        dg.addColorStop(0.55, `rgba(164, 84, 52, ${(a * 0.55).toFixed(3)})`);
        dg.addColorStop(1, 'rgba(130, 58, 36, 0)');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function renderEdlScene(w, h, t, isSummary) {
    const stage = isSummary ? 3 : clamp(state.edlStage, 1, 3);
    const prog = isSummary ? 1 : clamp(state.progress, 0, 1);

    /* Compute overall altitude normalized 0..1 */
    let altNorm = 0;
    if (!isSummary) {
      if (state.altitude != null && Number.isFinite(state.altitude)) {
        altNorm = clamp(state.altitude / 12000, 0, 1);
      } else {
        altNorm = stage === 1 ? lerp(1, 0.52, prog) : stage === 2 ? lerp(0.52, 0.16, prog) : lerp(0.16, 0, prog);
      }
    }

    const horizonY = drawMarsHorizon(w, h, altNorm, t);
    const groundY = horizonY + 14;
    const scale = clamp(h / 245, 0.8, 1.15);

    if (isSummary) {
      /* Landed victory tableau */
      const cx = w * 0.5;
      const cy = groundY - 17 * scale;
      drawRetroFlamesAndDust(cx, cy, groundY, 0, 0.25, t * 0.35, scale);
      drawCapsuleBody(cx, cy, 0, scale, true, false);
      return;
    }

    if (stage === 1) {
      /* Stage 1: Entry / Heatshield plasma cone + streaming sparks */
      const buffetX = isMotionAllowed() ? Math.sin(t * 37) * 1.4 : 0;
      const buffetY = isMotionAllowed() ? Math.cos(t * 43) * 1.1 : 0;
      const cx = lerp(w * 0.34, w * 0.46, prog) + buffetX;
      const cy = lerp(h * 0.34, h * 0.50, prog) + buffetY;
      const tilt = -0.52; /* ~30 deg entry angle */
      drawPlasmaEntry(cx, cy, tilt, t, scale);
      drawCapsuleBody(cx, cy, tilt, scale, false, true);
    } else if (stage === 2) {
      /* Stage 2: Supersonic striped parachute swaying gently */
      const sway = Math.sin(t * 2.3) * 0.11;
      const cx = w * 0.49 + Math.sin(t * 2.3) * 8;
      const cy = lerp(h * 0.48, groundY - 58 * scale, prog);
      drawSupersonicParachute(cx, cy, sway, scale);
      drawCapsuleBody(cx, cy, sway * 0.8, scale, false, false);
    } else {
      /* Stage 3: Powered descent retro-thrusters + billowing Martian dust + touchdown */
      const landed = prog >= 0.90 || (state.altitude != null && state.altitude <= 1);
      const cx = w * 0.5;
      const startY = Math.min(h * 0.46, groundY - 62 * scale);
      const endY = groundY - 17 * scale;
      const cy = landed ? endY : lerp(startY, endY, easeOutCubic(prog / 0.90));
      const flameStrength = landed ? 0 : clamp(1 - prog * 0.72, 0.22, 1);
      const dustStrength = clamp(0.35 + prog * 0.85, 0.35, 1);
      drawRetroFlamesAndDust(cx, cy, groundY, flameStrength, dustStrength, t, scale);
      drawCapsuleBody(cx, cy, 0, scale, prog > 0.35 || landed, false);
    }
  }

  /* ---------- Main render dispatcher ---------- */

  function renderFrame(t) {
    if (destroyed || !ctx) return;
    ctx.clearRect(0, 0, width, height);

    if (state.phase === 'edl') {
      renderEdlScene(width, height, t, false);
    } else if (state.phase === 'summary') {
      renderEdlScene(width, height, t, true);
    } else {
      renderCruiseScene(width, height, t, state.phase === 'command');
    }
  }

  /* ---------- RAF lifecycle (pauses when hidden / motion-off / reduced-motion) ---------- */

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTs = 0;
  }

  function tick(ts) {
    if (destroyed) return;
    if (!isMotionAllowed()) {
      stopLoop();
      updateHud();
      renderFrame(simTime);
      return;
    }
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.08, (ts - lastTs) / 1000);
    lastTs = ts;
    simTime += dt;
    renderFrame(simTime);
    rafId = requestAnimationFrame(tick);
  }

  function syncLoop() {
    if (destroyed) return;
    updateHud();
    if (isMotionAllowed()) {
      if (!rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(tick);
      }
    } else {
      stopLoop();
      renderFrame(simTime);
    }
  }

  /* ---------- Listeners & Observers ---------- */

  const onVisChange = () => syncLoop();
  document.addEventListener('visibilitychange', onVisChange);

  let mql = null;
  const onMqlChange = () => syncLoop();
  try {
    mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mql && typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onMqlChange);
    }
  } catch {
    mql = null;
  }

  let mo = null;
  try {
    mo = new MutationObserver(() => syncLoop());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  } catch {
    mo = null;
  }

  let ro = null;
  try {
    ro = new ResizeObserver(() => {
      if (roRaf) cancelAnimationFrame(roRaf);
      roRaf = requestAnimationFrame(() => {
        roRaf = 0;
        if (!destroyed) resize();
      });
    });
    ro.observe(root);
  } catch {
    ro = null;
  }

  let unsubLang = null;
  try {
    if (typeof onLangChange === 'function') {
      unsubLang = onLangChange(() => updateHud());
    }
  } catch {
    unsubLang = null;
  }

  resize();
  syncLoop();

  return {
    setState(next = {}) {
      if (destroyed || !next || typeof next !== 'object') return;
      if (next.phase != null) state.phase = String(next.phase);
      if (next.progress != null && Number.isFinite(Number(next.progress))) {
        state.progress = clamp(Number(next.progress), 0, 1);
      }
      if (next.edlStage != null) state.edlStage = normalizeStage(next.edlStage);
      if ('milestone' in next) {
        state.milestone = next.milestone == null ? null : clamp(Math.round(Number(next.milestone) || 1), 1, 3);
      }
      if ('velocity' in next) {
        state.velocity = next.velocity == null ? null : Number(next.velocity);
      }
      if ('altitude' in next) {
        state.altitude = next.altitude == null ? null : Number(next.altitude);
      }
      updateHud();
      if (!rafId) renderFrame(simTime);
    },
    destroy() {
      setBlackout(false);
      destroyed = true;
      stopLoop();
      if (roRaf) {
        cancelAnimationFrame(roRaf);
        roRaf = 0;
      }
      document.removeEventListener('visibilitychange', onVisChange);
      if (mql && typeof mql.removeEventListener === 'function') {
        mql.removeEventListener('change', onMqlChange);
      }
      if (mo) mo.disconnect();
      if (ro) ro.disconnect();
      if (typeof unsubLang === 'function') {
        try { unsubLang(); } catch { /* ignore */ }
      }
      root.remove();
    },
  };
}

export default mountEdlScene;
