/* ============================================================
   scene-preload.js
   Nạp dự đoán tài nguyên theo ngữ cảnh lúc trình duyệt rảnh.
   - Dùng requestIdleCallback (dự phòng setTimeout), không chặn luồng chính.
   - Giới hạn song song tối đa 2 ảnh, decoding='async'.
   - Bỏ qua khi navigator.connection.saveData bật hoặc effectiveType là '2g'/'slow-2g'.
   - Tự nhận diện màn chơi hiện tại qua DOM (#boot, .base-host, .p2-root)
     và chỉ làm ấm ảnh của màn kế tiếp.
   ============================================================ */

const SRC_BASE = new URL('.', import.meta.url).href;

const MAX_CONCURRENCY = 2;
const OBSERVER_DEBOUNCE_MS = 280;
const IDLE_TIMEOUT_MS = 2000;
const FALLBACK_IDLE_MS = 140;
const IMAGE_SAFETY_TIMEOUT_MS = 15000;

/* ---------- danh sách tài nguyên theo từng bước chuyển màn ---------- */

/* Menu -> khung đầu prologue/comic + nền & sprite cơ bản của Hab */
const MENU_NEXT_ASSETS = [
  'assets/art/screen-01.webp',
  'assets/art/screen-02.webp',
  'assets/art/screen-03.webp',
  'assets/art/screen-04.webp',
  'assets/art/bg-hab.webp',
  'assets/art/char-healthy.webp',
];

/* Trong lúc xem prologue / story -> phần còn lại của comic, truyện dự phòng và Hab */
const PROLOGUE_NEXT_ASSETS = [
  'assets/art/screen-05.webp',
  'assets/art/screen-06.webp',
  'assets/art/screen-07.webp',
  'assets/art/screen-08.webp',
  'assets/art/screen-09.webp',
  'assets/art/screen-10.webp',
  'assets/art/screen-11.webp',
  'assets/art/screen-12.webp',
  'assets/art/bg-hab.webp',
  'assets/art/char-healthy.webp',
  'assets/art/char-tired.webp',
  'assets/art/char-cold.webp',
  'assets/art/bg-farm.webp',
  'assets/art/bg-radio.webp',
  'assets/art/bg-workbench.webp',
  'assets/art/bg-airlock.webp',
  'assets/storm-coming.webp',
  'assets/storm-impact.webp',
  'assets/departure.webp',
  'assets/awake.webp',
  'assets/mars-surface.webp',
  'assets/art/bg-storm-wide.webp',
  'assets/art/bg-crew-running.webp',
  'assets/art/bg-running-pov.webp',
  'assets/art/bg-face-closeup.webp',
  'assets/art/bg-fall-buried.webp',
  'assets/art/bg-mars-orbit.webp',
  'assets/art/bg-waking-eyes.webp',
  'assets/art/bg-entering-hab.webp',
];

/* Trong Hab -> tile nông trại webp + chân dung phi hành đoàn */
const HAB_FARM_ASSETS = [
  'assets/art/farm/farm-0-empty.webp',
  'assets/art/farm/farm-1-sprout.webp',
  'assets/art/farm/farm-2-growing.webp',
  'assets/art/farm/farm-3-harvest.webp',
];

const HAB_CREW_ASSETS = [
  'assets/art/crew/crew-commander.webp',
  'assets/art/crew/crew-comms.webp',
  'assets/art/crew/crew-engineer.webp',
];

/* Các nền phụ của Hab & hồi tưởng (chuyển từ preloader.js sang đây) */
const HAB_SECONDARY_ASSETS = [
  'assets/art/bg-farm.webp',
  'assets/art/bg-radio.webp',
  'assets/art/bg-workbench.webp',
  'assets/art/bg-airlock.webp',
  'assets/art/char-tired.webp',
  'assets/art/char-cold.webp',
  'assets/art/icon-mro-satellite.webp',
  'assets/art/icon-dsn-dish.webp',
  'assets/art/icon-uhf-transmitter.webp',
  'assets/art/icon-hex-packet.webp',
  'assets/art/banners/comms-power-bay.webp',
  'assets/art/banners/comms-mro-pass.webp',
  'assets/art/banners/comms-dsn-earth.webp',
  'assets/art/banners/eva-sector-banner.webp',
  'assets/art/banners/probe-wreck-banner.webp',
  'assets/art/banners/lifesupport-bay-banner.webp',
  'assets/art/icon-circuit-board.webp',
  'assets/art/mem-family-photo.webp',
  'assets/art/bg-houston-kitchen.webp',
  'assets/art/bg-moving-boxes.webp',
  'assets/art/bg-kid-doorway.webp',
  'assets/art/bg-family-kitchen-night.webp',
  'assets/art/bg-farewell-door.webp',
];

/* Chuyển tiếp giữa Giai đoạn 1 và Giai đoạn 2 */
const STAGE1_TO_2_CUTSCENE_ASSETS = [
  'assets/art/beacon/beacon-01.webp',
  'assets/art/beacon/beacon-02.webp',
  'assets/art/beacon/beacon-03.webp',
  'assets/art/beacon/beacon-04.webp',
  'assets/art/beacon/beacon-05.webp',
  'assets/art/bg-im-01.webp',
  'assets/art/bg-im-02.webp',
  'assets/art/bg-im-03.webp',
  'assets/art/bg-im-04.webp',
  'assets/art/bg-im-05.webp',
  'assets/art/bg-im-06.webp',
  'assets/art/bg-im-07.webp',
  'assets/art/bg-im-08.webp',
  'assets/art/bg-im-09.webp',
  'assets/art/bg-im-10.webp',
  'assets/art/bg-im-11.webp',
  'assets/art/bg-im-12.webp',
  'assets/art/bg-im-13.webp',
];

/* Nền thật của Phase 2 (đối chiếu trực tiếp phase2/*.css và phase2/assets/) */
const PHASE2_BG_PATHS = [
  'assets/p2-stars-bg.webp',
  'assets/p2-radar-room.webp',
  'assets/p2-assembly-bay.webp',
  'assets/p2-orbit-map.webp',
  'assets/p2-edl-sky.webp',
  'assets/art/objectives/supplies.webp',
  'assets/art/objectives/mav-kit.webp',
  'assets/art/launchpad-night-banner.webp',
  'assets/backdrop-mars.svg',
  'assets/p2-radar-grid.svg',
  'assets/p2-dsn-map.svg',
  'assets/p2-launch-pad.svg',
];

/* Ảnh kết thúc Giai đoạn 1 và Giai đoạn 2 + True Ending */
const STAGE1_ENDING_ASSETS = [
  'assets/art/ending_hypoxia.webp',
  'assets/art/ending_dehydration.webp',
  'assets/art/ending_starvation.webp',
  'assets/art/ending_blackout.webp',
];

const STAGE2_ENDING_ASSETS = [
  'assets/art/ending_orbit_miss.webp',
  'assets/art/ending_mutiny.webp',
  'assets/art/ending_comms_lost.webp',
  'assets/art/ending_edl_crash.webp',
  'assets/art/true-ending-01.webp',
  'assets/art/true-ending-02.webp',
  'assets/art/true-ending-03.webp',
  'assets/art/true-ending-04.webp',
  'assets/art/true-ending-05.webp',
  'assets/art/true-ending-06.webp',
  'assets/art/true-ending-07.webp',
  'assets/art/true-ending-08.webp',
  'assets/art/banners/victory-reunion.webp',
];

/* ---------- trạng thái ---------- */

let initialized = false;
let destroyed = false;

const seenUrls = new Set();
const inFlightImgs = new Set();
let pendingQueue = [];
let activeCount = 0;

let idleHandle = 0;
let idleIsRic = false;
let evalTimer = 0;
let bootWaitTimer = 0;
let observer = null;
let p2BasePromise = null;
let connObj = null;

/* ---------- kiểm tra mạng & DOM ---------- */

function shouldSkipForNetwork() {
  try {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return false;
    if (conn.saveData) return true;
    const et = typeof conn.effectiveType === 'string' ? conn.effectiveType.toLowerCase() : '';
    if (et === '2g' || et === 'slow-2g') return true;
  } catch { /* bỏ qua nếu trình duyệt chặn đọc */ }
  return false;
}

function isElVisible(el) {
  if (!el || !el.isConnected || el.hidden) return false;
  if (el.style.display === 'none' || el.style.visibility === 'hidden') return false;
  try {
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') {
      return false;
    }
  } catch { /* bỏ qua */ }
  return true;
}

function isBootOverlayBlocking() {
  const pre = document.querySelector('.pre-root');
  if (pre && !pre.classList.contains('pre-out') && isElVisible(pre)) return true;
  const pb = document.getElementById('pb');
  if (pb && !pb.classList.contains('pb-out') && isElVisible(pb)) return true;
  return false;
}

function stage1Done() {
  try {
    return localStorage.getItem('smdg.stage1Done') === '1';
  } catch {
    return false;
  }
}

function hasSavedGame() {
  try {
    return !!(localStorage.getItem('smdg.save') || localStorage.getItem('smdg.stats'));
  } catch {
    return false;
  }
}

function isNearStage1Ending() {
  if (document.querySelector('.hud2-vital.is-danger, .hud2-st[data-level="fail"], .hud-cell.is-danger, .hud-cell.is-critical')) {
    return true;
  }
  try {
    const raw = localStorage.getItem('smdg.stats');
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const st = (parsed && parsed.stats) ? parsed.stats : parsed;
    if (!st || typeof st !== 'object') return false;
    const lowNum = (v, limit) => typeof v === 'number' && Number.isFinite(v) && v <= limit;
    if (
      lowNum(st.oxygen, 35) ||
      lowNum(st.water, 35) ||
      lowNum(st.calories, 35) ||
      lowNum(st.power, 30) ||
      lowNum(st.seal, 60)
    ) {
      return true;
    }
    const day = Number.isFinite(st.day)
      ? st.day
      : (Number.isFinite(st.totalMinutes) ? Math.floor(st.totalMinutes / 1440) + 1 : 1);
    if (day >= 28) return true;
  } catch { /* bỏ qua */ }
  return false;
}

function isNearStage2Ending() {
  if (document.querySelector('.cm4, .exv, .edlsc, .tj-root, .flt, .flight-host, .p2-gauge.is-fail')) {
    return true;
  }
  const currentStep = document.querySelector('.p2-step.is-current .p2-step-dot');
  if (currentStep) {
    const stepNum = Number(currentStep.textContent);
    if (Number.isFinite(stepNum) && stepNum >= 3) return true;
  }
  return false;
}

async function resolvePhase2Base() {
  if (typeof document !== 'undefined') {
    const link = document.querySelector('link[href*="phase2.css"]');
    if (link && link.href) {
      return link.href.replace(/phase2\.css(?:\?.*)?$/, '');
    }
  }
  if (p2BasePromise) return p2BasePromise;
  p2BasePromise = (async () => {
    const candidates = [
      new URL('phase2/', SRC_BASE).href,
      new URL('../phase2/', SRC_BASE).href,
    ];
    for (const base of candidates) {
      try {
        const res = await fetch(base + 'assets/p2-stars-bg.webp', { method: 'HEAD' });
        if (res && res.ok) return base;
      } catch { /* thử đường dẫn kế */ }
    }
    return candidates[0];
  })();
  return p2BasePromise;
}

function toSrcUrls(relPaths) {
  return relPaths.map((p) => (/^(https?:|\/)/.test(p) ? p : SRC_BASE + p));
}

function detectScene() {
  if (typeof document === 'undefined') return 'idle';

  if (document.querySelector('.ending-root, .te-root, .te-sum')) {
    return 'ending';
  }
  const p2 = document.querySelector('.p2-root, .p2-host');
  if (p2 && isElVisible(p2)) {
    return 'phase2';
  }
  const flight = document.querySelector('.flight-host, .flt');
  if (flight && isElVisible(flight)) {
    return 'flight';
  }
  const intermission = document.querySelector('.intermission-root, .beacon-root');
  if (intermission && isElVisible(intermission)) {
    return 'transition';
  }
  const comms = document.querySelector('.comms-host');
  if (comms && isElVisible(comms)) {
    return 'comms';
  }
  const baseHost = document.querySelector('.base-host');
  if (baseHost && isElVisible(baseHost)) {
    return 'hab';
  }
  const opening = document.querySelector('.prologue-root, .story-screen, .story-root, .intro-overlay');
  if (opening && isElVisible(opening)) {
    return 'opening';
  }
  const boot = document.getElementById('boot');
  if (boot && isElVisible(boot)) {
    return 'menu';
  }
  return 'idle';
}

async function collectTargetsForScene(scene) {
  const urls = [];
  const s1Done = stage1Done();

  if (scene === 'menu') {
    urls.push(...toSrcUrls(MENU_NEXT_ASSETS));
    if (hasSavedGame()) {
      urls.push(...toSrcUrls(HAB_SECONDARY_ASSETS.slice(0, 6)));
    }
    if (s1Done) {
      const p2Base = await resolvePhase2Base();
      for (let i = 0; i < PHASE2_BG_PATHS.length; i += 1) {
        urls.push(p2Base + PHASE2_BG_PATHS[i]);
      }
    }
    return urls;
  }

  if (scene === 'opening') {
    urls.push(...toSrcUrls(PROLOGUE_NEXT_ASSETS));
    return urls;
  }

  if (scene === 'hab' || scene === 'comms') {
    urls.push(...toSrcUrls(HAB_FARM_ASSETS));
    urls.push(...toSrcUrls(HAB_CREW_ASSETS));
    if (isNearStage1Ending()) {
      urls.push(...toSrcUrls(STAGE1_ENDING_ASSETS));
    }
    if (s1Done || scene === 'comms') {
      const p2Base = await resolvePhase2Base();
      for (let i = 0; i < PHASE2_BG_PATHS.length; i += 1) {
        urls.push(p2Base + PHASE2_BG_PATHS[i]);
      }
      urls.push(...toSrcUrls(STAGE1_TO_2_CUTSCENE_ASSETS));
    }
    urls.push(...toSrcUrls(HAB_SECONDARY_ASSETS));
    return urls;
  }

  if (scene === 'transition') {
    const p2Base = await resolvePhase2Base();
    for (let i = 0; i < PHASE2_BG_PATHS.length; i += 1) {
      urls.push(p2Base + PHASE2_BG_PATHS[i]);
    }
    urls.push(...toSrcUrls(STAGE1_TO_2_CUTSCENE_ASSETS));
    return urls;
  }

  if (scene === 'phase2') {
    const p2Base = await resolvePhase2Base();
    for (let i = 0; i < PHASE2_BG_PATHS.length; i += 1) {
      urls.push(p2Base + PHASE2_BG_PATHS[i]);
    }
    if (isNearStage2Ending()) {
      urls.push(...toSrcUrls(HAB_CREW_ASSETS));
      urls.push(...toSrcUrls(STAGE2_ENDING_ASSETS));
    }
    return urls;
  }

  if (scene === 'flight') {
    urls.push(...toSrcUrls(HAB_CREW_ASSETS));
    urls.push(...toSrcUrls(STAGE2_ENDING_ASSETS));
    return urls;
  }

  return urls;
}

/* ---------- hàng đợi nạp lúc rảnh ---------- */

function cancelScheduledIdle() {
  if (!idleHandle) return;
  if (idleIsRic && typeof window.cancelIdleCallback === 'function') {
    window.cancelIdleCallback(idleHandle);
  } else {
    clearTimeout(idleHandle);
  }
  idleHandle = 0;
  idleIsRic = false;
}

function scheduleIdleWork(fn) {
  if (idleHandle || destroyed) return;
  if (typeof window.requestIdleCallback === 'function') {
    idleIsRic = true;
    idleHandle = window.requestIdleCallback((deadline) => {
      idleHandle = 0;
      idleIsRic = false;
      fn(deadline);
    }, { timeout: IDLE_TIMEOUT_MS });
  } else {
    idleIsRic = false;
    idleHandle = window.setTimeout(() => {
      idleHandle = 0;
      fn({ timeRemaining: () => 16, didTimeout: false });
    }, FALLBACK_IDLE_MS);
  }
}

function preloadImage(url) {
  const img = new Image();
  img.decoding = 'async';
  activeCount += 1;
  inFlightImgs.add(img);

  let settled = false;
  let timer = 0;

  const done = () => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    img.onload = null;
    img.onerror = null;
    inFlightImgs.delete(img);
    activeCount = Math.max(0, activeCount - 1);
    if (!destroyed && pendingQueue.length > 0) {
      schedulePump();
    }
  };

  timer = window.setTimeout(done, IMAGE_SAFETY_TIMEOUT_MS);
  img.onload = done;
  img.onerror = done;
  img.src = url;
}

function pump(deadline) {
  if (destroyed || document.hidden) return;
  if (shouldSkipForNetwork()) {
    pendingQueue = [];
    return;
  }
  if (isBootOverlayBlocking()) {
    scheduleEvaluate(450);
    return;
  }

  while (activeCount < MAX_CONCURRENCY && pendingQueue.length > 0) {
    if (deadline && !deadline.didTimeout && typeof deadline.timeRemaining === 'function' && deadline.timeRemaining() < 2) {
      break;
    }
    const url = pendingQueue.shift();
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    preloadImage(url);
  }

  if (pendingQueue.length > 0 && activeCount < MAX_CONCURRENCY) {
    schedulePump();
  }
}

function schedulePump() {
  if (destroyed || document.hidden || pendingQueue.length === 0) return;
  if (shouldSkipForNetwork()) {
    pendingQueue = [];
    return;
  }
  scheduleIdleWork(pump);
}

/* ---------- đánh giá ngữ cảnh & lập lịch ---------- */

async function evaluateScene() {
  if (destroyed || typeof document === 'undefined') return;
  if (document.hidden || shouldSkipForNetwork()) {
    pendingQueue = [];
    return;
  }
  if (isBootOverlayBlocking()) {
    if (!bootWaitTimer) {
      bootWaitTimer = window.setTimeout(() => {
        bootWaitTimer = 0;
        evaluateScene();
      }, 450);
    }
    return;
  }

  const scene = detectScene();
  if (scene === 'idle' || scene === 'ending') {
    pendingQueue = [];
    return;
  }

  const candidates = await collectTargetsForScene(scene);
  if (destroyed) return;

  // Giữ lại danh sách mới theo đúng thứ tự ưu tiên của màn hiện tại, bỏ URL đã nạp
  const nextQueue = [];
  const nextSet = new Set();
  for (let i = 0; i < candidates.length; i += 1) {
    const u = candidates[i];
    if (!u || seenUrls.has(u) || nextSet.has(u)) continue;
    nextSet.add(u);
    nextQueue.push(u);
  }

  pendingQueue = nextQueue;
  if (pendingQueue.length > 0) {
    schedulePump();
  }
}

function scheduleEvaluate(delayMs = OBSERVER_DEBOUNCE_MS) {
  if (destroyed) return;
  if (evalTimer) return;
  evalTimer = window.setTimeout(() => {
    evalTimer = 0;
    evaluateScene();
  }, delayMs);
}

function onVisibilityOrNetChange() {
  if (document.hidden || shouldSkipForNetwork()) {
    cancelScheduledIdle();
    if (shouldSkipForNetwork()) pendingQueue = [];
    return;
  }
  scheduleEvaluate(120);
}

/* ---------- API công khai ---------- */

export function initScenePreload() {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;
  destroyed = false;

  const start = () => {
    if (destroyed) return;
    if (typeof MutationObserver !== 'undefined' && document.body) {
      observer = new MutationObserver(() => scheduleEvaluate());
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'style', 'class', 'data-level'],
      });
    }

    document.addEventListener('visibilitychange', onVisibilityOrNetChange);
    window.addEventListener('storage', onVisibilityOrNetChange);

    try {
      connObj = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
      if (connObj && typeof connObj.addEventListener === 'function') {
        connObj.addEventListener('change', onVisibilityOrNetChange);
      }
    } catch { connObj = null; }

    scheduleEvaluate(350);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}

export function destroyScenePreload() {
  if (!initialized) return;
  initialized = false;
  destroyed = true;
  cancelScheduledIdle();
  if (evalTimer) {
    clearTimeout(evalTimer);
    evalTimer = 0;
  }
  if (bootWaitTimer) {
    clearTimeout(bootWaitTimer);
    bootWaitTimer = 0;
  }
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityOrNetChange);
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('storage', onVisibilityOrNetChange);
  }
  if (connObj && typeof connObj.removeEventListener === 'function') {
    connObj.removeEventListener('change', onVisibilityOrNetChange);
    connObj = null;
  }
  for (const img of inFlightImgs) {
    img.onload = null;
    img.onerror = null;
  }
  inFlightImgs.clear();
  pendingQueue = [];
  activeCount = 0;
}

export function getPreloadState() {
  return {
    initialized,
    scene: detectScene(),
    queued: pendingQueue.length,
    active: activeCount,
    seen: seenUrls.size,
    skippedNetwork: shouldSkipForNetwork(),
  };
}

initScenePreload();
