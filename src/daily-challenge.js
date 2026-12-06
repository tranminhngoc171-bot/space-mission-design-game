/* ============================================================
   daily-challenge.js
   Pillar 2: Thử thách Sứ mệnh Hằng ngày & Thẻ Telemetry chia sẻ.
   - Hạt giống tất định theo ngày địa phương YYYY-MM-DD (ARES-YYYY-MMDD)
   - Tham số quỹ đạo Sao Hỏa (khoảng cách & độ trễ ánh sáng vật lý thực)
   - Ràng buộc NASA hằng ngày (5 chế độ song ngữ VI/EN)
   - Chuỗi ngày (streak) lưu trong localStorage 'smdg.daily'
   - Phím tắt toàn cục D để bật/tắt bảng Thử thách
   ============================================================ */

import { getLang, onLangChange } from './i18n.js';

const BASE = new URL('.', import.meta.url).href;
const CSS_ID = 'daily-css';
const STORAGE_KEY = 'smdg.daily';
const SEED_KEY = 'smdg.dailySeed';
const ENDINGS_KEY = 'smdg.endings';
const TOTAL_ENDINGS = 9;
const LIVE_URL = 'https://bersious.io.vn/nasa';
const SPEED_OF_LIGHT_KMS = 299792.458;

const MODIFIERS = [
  {
    id: 'dust_storm',
    tag: 'τ > 4.0 · MEDA',
    vi: {
      title: 'Bão bụi toàn cầu',
      desc: 'Độ sâu quang học khí quyển tăng cao khiến giàn pin mặt trời chỉ còn 35% công suất — ưu tiên cắt tải không thiết yếu trước khi phát cầu cứu.',
    },
    en: {
      title: 'Global Dust Storm',
      desc: 'Elevated atmospheric optical depth cuts solar array output to 35% — shed non-essential loads early before transmitting.',
    },
  },
  {
    id: 'tight_budget',
    tag: 'CAPEX · LIMIT',
    vi: {
      title: 'Trần ngân sách siết chặt',
      desc: 'Dự phòng ngân sách cứu hộ bị thu hẹp — tối ưu cấu hình mô-đun tàu cứu hộ để đạt đủ Δv mà không vượt trần chi phí.',
    },
    en: {
      title: 'Tight Budget Window',
      desc: 'Reduced mission reserve — optimize rescue spacecraft modules to meet Δv requirements strictly under the cost ceiling.',
    },
  },
  {
    id: 'solar_flare',
    tag: 'SPE · RADIATION',
    vi: {
      title: 'Cảnh báo bão mặt trời',
      desc: 'Hoạt động bùng phát proton mặt trời gia tăng — cân nhắc lá chắn bức xạ và giữ vững đồng thuận phi hành đoàn qua các pha cảnh báo.',
    },
    en: {
      title: 'Solar Flare Alert',
      desc: 'Elevated Solar Particle Event (SPE) risk — weigh radiation shielding mass and maintain crew cohesion through flare alerts.',
    },
  },
  {
    id: 'fast_transfer',
    tag: 'Δv +5% · TCM',
    vi: {
      title: 'Quỹ đạo chuyển tiếp gấp',
      desc: 'Cửa sổ chuyển tiếp Hohmann thu hẹp — duy trì biên Δv dự phòng trên 5% cho cả ba lần đốt hiệu chỉnh quỹ đạo (TCM).',
    },
    en: {
      title: 'High-Speed Transfer',
      desc: 'Compressed Hohmann launch window — maintain >5% spare Δv margin across all three Trajectory Correction Maneuvers (TCM).',
    },
  },
  {
    id: 'dsn_blackout',
    tag: 'X-BAND · DSN',
    vi: {
      title: 'Suy hao tín hiệu DSN',
      desc: 'Nhiễu giao hội mặt trời làm hẹp băng thông về Trái Đất — đóng gói khung 16 byte telemetry thật chặt trong cửa sổ bay ngang MRO.',
    },
    en: {
      title: 'Deep Space Blackout',
      desc: 'Solar conjunction degrades X-band downlink — pack the 16-byte telemetry frame tightly within the 90-second MRO pass.',
    },
  },
];

const COPY = {
  vi: {
    eyebrow: 'Bản tin quỹ đạo hằng ngày',
    title: 'Thử thách Sứ mệnh',
    close: 'Đóng bảng Thử thách',
    callsign: 'Hiệu danh hôm nay',
    targetGrade: 'Hạng mục tiêu',
    distance: 'Khoảng cách Sao Hỏa',
    distanceSub: 'Cự ly Trái Đất – Sao Hỏa',
    delay: 'Độ trễ tín hiệu 1 chiều',
    delaySub: 'Truyền sóng ánh sáng (c)',
    streak: 'Chuỗi ngày liên tiếp',
    streakUnit: (n) => (n === 1 ? '1 ngày' : `${n} ngày`),
    streakSubDone: 'Đã kích hoạt hôm nay',
    streakSubIdle: 'Bắt đầu để giữ chuỗi',
    endings: 'Kết thúc đã mở khoá',
    endingsSub: 'Bộ sưu tập kết cục',
    modifierLabel: 'Ràng buộc NASA hôm nay',
    startBtn: 'Bắt đầu Thử thách',
    copyBtn: 'Sao chép Thẻ Sứ mệnh',
    copiedBtn: 'Đã sao chép thẻ!',
    toastCopied: 'Đã sao chép Thẻ Sứ mệnh vào bộ nhớ tạm.',
    toastFailed: 'Không thể sao chép tự động — hãy thử lại.',
    hint: 'Phím D để bật/tắt · Esc để đóng',
    millionKm: 'triệu km',
    minUnit: 'phút',
    cardHeader: 'ABANDONN · THẺ SỨ MỆNH HẰNG NGÀY',
    cardLineDist: (d, delay) => `Sao Hỏa: ${d} triệu km · Trễ 1 chiều: ${delay} phút`,
    cardLineMod: (title, grade) => `Ràng buộc: ${title} · Mục tiêu: Hạng ${grade}`,
    cardLineProg: (endings, streak) => `Kết thúc: ${endings}/${TOTAL_ENDINGS} · Chuỗi ngày: ${streak}`,
  },
  en: {
    eyebrow: 'Daily Orbital Briefing',
    title: 'Daily Mission Challenge',
    close: 'Close Daily Challenge',
    callsign: "Today's Callsign",
    targetGrade: 'Target Grade',
    distance: 'Mars Distance',
    distanceSub: 'Earth – Mars range',
    delay: 'One-Way Signal Delay',
    delaySub: 'Light-time travel (c)',
    streak: 'Daily Streak',
    streakUnit: (n) => (n === 1 ? '1 day' : `${n} days`),
    streakSubDone: 'Logged today',
    streakSubIdle: 'Launch to extend streak',
    endings: 'Unlocked Endings',
    endingsSub: 'Ending archive progress',
    modifierLabel: "Today's NASA Constraint",
    startBtn: 'Start Daily Mission',
    copyBtn: 'Copy Mission Card',
    copiedBtn: 'Mission Card Copied!',
    toastCopied: 'Mission Card copied to clipboard.',
    toastFailed: 'Could not copy automatically — please try again.',
    hint: 'Press D to toggle · Esc to close',
    millionKm: 'M km',
    minUnit: 'min',
    cardHeader: 'ABANDONN · DAILY MISSION CARD',
    cardLineDist: (d, delay) => `Mars: ${d}M km · One-way delay: ${delay} min`,
    cardLineMod: (title, grade) => `Modifier: ${title} · Target: Grade ${grade}`,
    cardLineProg: (endings, streak) => `Endings: ${endings}/${TOTAL_ENDINGS} · Streak: ${streak}`,
  },
};

let overlayRoot = null;
let dailyOpen = false;
let lastFocus = null;
let copyResetTimer = null;
let initialized = false;

/* ---------- deterministic PRNG & date helpers ---------- */

function formatDateYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayYMD(date = new Date()) {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return formatDateYMD(prev);
}

function createRng(seed) {
  let state = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeDailyBriefing(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const dateStr = `${y}-${m}-${d}`;
  const seed = Number(`${y}${m}${d}`);
  const callsign = `ARES-${y}-${m}${d}`;

  const rng = createRng(seed);
  // Real Earth-Mars distance range: 58 to 385 million km
  const distanceMkm = Number((58 + rng() * (385 - 58)).toFixed(1));
  // Real physics: one-way light-time delay in minutes
  const delayMin = Number(((distanceMkm * 1e6) / SPEED_OF_LIGHT_KMS / 60).toFixed(2));
  const modIndex = Math.floor(rng() * MODIFIERS.length);
  const modifier = MODIFIERS[modIndex];
  const targetGrade = rng() < 0.45 ? 'S' : 'A';

  return {
    dateStr,
    seed,
    callsign,
    distanceMkm,
    delayMin,
    modifier,
    targetGrade,
  };
}

/* ---------- storage helpers ---------- */

function readDailyStore() {
  const fallback = {
    lastDate: null,
    streak: 0,
    completedDates: [],
    bestByDate: {},
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      lastDate: typeof parsed.lastDate === 'string' ? parsed.lastDate : null,
      streak: Number.isFinite(parsed.streak) && parsed.streak >= 0 ? Math.floor(parsed.streak) : 0,
      completedDates: Array.isArray(parsed.completedDates)
        ? parsed.completedDates.filter((x) => typeof x === 'string')
        : [],
      bestByDate: parsed.bestByDate && typeof parsed.bestByDate === 'object' && !Array.isArray(parsed.bestByDate)
        ? { ...parsed.bestByDate }
        : {},
    };
  } catch {
    return fallback;
  }
}

function writeDailyStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

function getUnlockedEndingsCount() {
  try {
    const raw = localStorage.getItem(ENDINGS_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return 0;
    const ids = new Set(parsed.filter((item) => item && typeof item.id === 'string').map((item) => item.id));
    return Math.min(TOTAL_ENDINGS, ids.size);
  } catch {
    return 0;
  }
}

function computeActiveStreak(store, now = new Date()) {
  const today = formatDateYMD(now);
  const yesterday = getYesterdayYMD(now);
  if (store.lastDate === today || store.lastDate === yesterday) {
    return store.streak;
  }
  return 0;
}

function markTodayAttempt(now = new Date()) {
  const today = formatDateYMD(now);
  const yesterday = getYesterdayYMD(now);
  const store = readDailyStore();

  if (store.lastDate === today) {
    if (store.streak < 1) store.streak = 1;
  } else if (store.lastDate === yesterday) {
    store.streak += 1;
    store.lastDate = today;
  } else {
    store.streak = 1;
    store.lastDate = today;
  }

  if (!store.completedDates.includes(today)) {
    store.completedDates.push(today);
  }
  if (!store.bestByDate[today]) {
    store.bestByDate[today] = 'ATTEMPT';
  }

  writeDailyStore(store);
  return store;
}

export function getDailyStatus(now = new Date()) {
  const briefing = computeDailyBriefing(now);
  const store = readDailyStore();
  const activeStreak = computeActiveStreak(store, now);
  const completedToday = store.lastDate === briefing.dateStr || store.completedDates.includes(briefing.dateStr);
  const unlockedEndings = getUnlockedEndingsCount();

  return {
    ...briefing,
    streak: activeStreak,
    completedToday,
    completedDates: store.completedDates,
    bestByDate: store.bestByDate,
    unlockedEndings,
    totalEndings: TOTAL_ENDINGS,
  };
}

/* ---------- clipboard & shareable telemetry card ---------- */

function formatDelayMinSec(delayMin) {
  const totalSec = Math.round(delayMin * 60);
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}m ${secs}s`;
}

function buildShareCardText(status, lang) {
  const c = COPY[lang] || COPY.vi;
  const modText = status.modifier[lang] || status.modifier.vi;
  const lines = [
    `${c.cardHeader}`,
    `${status.callsign} (${status.dateStr})`,
    c.cardLineDist(status.distanceMkm.toFixed(1), status.delayMin.toFixed(2)),
    c.cardLineMod(modText.title, status.targetGrade),
    c.cardLineProg(status.unlockedEndings, status.streak),
    LIVE_URL,
  ];
  return lines.join('\n');
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fallback below */
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/* ---------- CSS injection & DOM guards ---------- */

function injectCss() {
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement('link');
  link.id = CSS_ID;
  link.rel = 'stylesheet';
  link.href = BASE + 'css/daily-challenge.css';
  document.head.appendChild(link);
}

function isEditableTarget(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return !!el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]');
}

function isVisibleElement(el) {
  if (!el || el.hidden) return false;
  if (el.closest('[hidden]')) return false;
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function hasOtherModalOpen() {
  const candidates = document.querySelectorAll(
    '[role="dialog"][aria-modal="true"], .settings-overlay, .ach-overlay.is-open, .kb-overlay.is-open, .dev-overlay'
  );
  for (const el of candidates) {
    if (overlayRoot && (el === overlayRoot || overlayRoot.contains(el))) continue;
    if (isVisibleElement(el)) return true;
  }
  return false;
}

/* ---------- modal rendering ---------- */

function formatDisplayDate(dateStr, lang) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(lang === 'en' ? 'en-US' : 'vi-VN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function renderModal() {
  if (!overlayRoot) return;
  const lang = getLang() === 'en' ? 'en' : 'vi';
  const c = COPY[lang];
  const status = getDailyStatus();
  const modText = status.modifier[lang] || status.modifier.vi;
  const q = (sel) => overlayRoot.querySelector(sel);

  q('.daily-eyebrow').textContent = c.eyebrow;
  q('.daily-title').textContent = c.title;
  q('.daily-date-chip').textContent = formatDisplayDate(status.dateStr, lang);
  q('.daily-close').setAttribute('aria-label', c.close);

  q('[data-daily="callsign-label"]').textContent = c.callsign;
  q('[data-daily="callsign-val"]').textContent = status.callsign;
  q('[data-daily="grade-label"]').textContent = c.targetGrade;
  q('[data-daily="grade-val"]').textContent = status.targetGrade;

  q('[data-daily="dist-label"]').textContent = c.distance;
  q('[data-daily="dist-val"]').textContent = `${status.distanceMkm.toFixed(1)} ${c.millionKm}`;
  q('[data-daily="dist-sub"]').textContent = c.distanceSub;

  q('[data-daily="delay-label"]').textContent = c.delay;
  q('[data-daily="delay-val"]').textContent = `${status.delayMin.toFixed(2)} ${c.minUnit}`;
  q('[data-daily="delay-sub"]').textContent = `${formatDelayMinSec(status.delayMin)} · ${c.delaySub}`;

  q('[data-daily="streak-label"]').textContent = c.streak;
  q('[data-daily="streak-val"]').textContent = c.streakUnit(status.streak);
  q('[data-daily="streak-sub"]').textContent = status.completedToday ? c.streakSubDone : c.streakSubIdle;

  q('[data-daily="endings-label"]').textContent = c.endings;
  q('[data-daily="endings-val"]').textContent = `${status.unlockedEndings}/${status.totalEndings}`;
  q('[data-daily="endings-sub"]').textContent = c.endingsSub;

  q('[data-daily="mod-label"]').textContent = c.modifierLabel;
  q('[data-daily="mod-tag"]').textContent = status.modifier.tag;
  q('[data-daily="mod-title"]').textContent = modText.title;
  q('[data-daily="mod-desc"]').textContent = modText.desc;

  q('[data-daily="start-text"]').textContent = c.startBtn;
  const copyBtn = q('.daily-btn-copy');
  if (!copyBtn.classList.contains('is-copied')) {
    q('[data-daily="copy-text"]').textContent = c.copyBtn;
  }
  q('.daily-hint').textContent = c.hint;
}

function handleStartClick() {
  const status = getDailyStatus();
  try {
    localStorage.setItem(SEED_KEY, String(status.seed));
  } catch {
    /* ignore storage quota/privacy errors */
  }
  markTodayAttempt();
  closeDailyChallenge();
  const startBtn = document.getElementById('start');
  if (startBtn && typeof startBtn.click === 'function') {
    startBtn.click();
  }
}

async function handleCopyClick() {
  const lang = getLang() === 'en' ? 'en' : 'vi';
  const c = COPY[lang];
  const status = getDailyStatus();
  const text = buildShareCardText(status, lang);
  const ok = await copyTextToClipboard(text);

  if (typeof window !== 'undefined' && typeof window.__smdgToast === 'function') {
    window.__smdgToast(ok ? c.toastCopied : c.toastFailed);
  }

  if (!overlayRoot) return;
  const copyBtn = overlayRoot.querySelector('.daily-btn-copy');
  const labelEl = overlayRoot.querySelector('[data-daily="copy-text"]');
  if (copyBtn && labelEl) {
    if (copyResetTimer) clearTimeout(copyResetTimer);
    if (ok) {
      copyBtn.classList.add('is-copied');
      labelEl.textContent = c.copiedBtn;
    } else {
      labelEl.textContent = c.toastFailed;
    }
    copyResetTimer = setTimeout(() => {
      copyResetTimer = null;
      if (!overlayRoot) return;
      const curLang = getLang() === 'en' ? 'en' : 'vi';
      copyBtn.classList.remove('is-copied');
      labelEl.textContent = COPY[curLang].copyBtn;
    }, 2200);
  }
}

function ensureModalDom() {
  if (overlayRoot) return;
  overlayRoot = document.createElement('div');
  overlayRoot.className = 'daily-overlay';
  overlayRoot.setAttribute('role', 'dialog');
  overlayRoot.setAttribute('aria-modal', 'true');
  overlayRoot.setAttribute('aria-labelledby', 'daily-modal-title');
  overlayRoot.innerHTML = `
    <div class="daily-backdrop" data-daily-close></div>
    <div class="daily-panel" tabindex="-1">
      <header class="daily-head">
        <div class="daily-head-title">
          <p class="daily-eyebrow"></p>
          <h2 class="daily-title" id="daily-modal-title"></h2>
        </div>
        <div class="daily-head-right">
          <span class="daily-date-chip"></span>
          <button type="button" class="daily-close" data-daily-close>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
      </header>

      <div class="daily-banner">
        <div class="daily-callsign-wrap">
          <span class="daily-label" data-daily="callsign-label"></span>
          <span class="daily-callsign" data-daily="callsign-val"></span>
        </div>
        <div class="daily-grade-pill">
          <span class="daily-grade-label" data-daily="grade-label"></span>
          <span class="daily-grade-val" data-daily="grade-val"></span>
        </div>
      </div>

      <div class="daily-metrics">
        <div class="daily-metric">
          <span class="daily-label" data-daily="dist-label"></span>
          <span class="daily-metric-val is-cyan" data-daily="dist-val"></span>
          <span class="daily-metric-sub" data-daily="dist-sub"></span>
        </div>
        <div class="daily-metric">
          <span class="daily-label" data-daily="delay-label"></span>
          <span class="daily-metric-val is-accent" data-daily="delay-val"></span>
          <span class="daily-metric-sub" data-daily="delay-sub"></span>
        </div>
        <div class="daily-metric">
          <span class="daily-label" data-daily="streak-label"></span>
          <span class="daily-metric-val" data-daily="streak-val"></span>
          <span class="daily-metric-sub" data-daily="streak-sub"></span>
        </div>
        <div class="daily-metric">
          <span class="daily-label" data-daily="endings-label"></span>
          <span class="daily-metric-val" data-daily="endings-val"></span>
          <span class="daily-metric-sub" data-daily="endings-sub"></span>
        </div>
      </div>

      <section class="daily-mod">
        <div class="daily-mod-top">
          <span class="daily-label" data-daily="mod-label"></span>
          <span class="daily-mod-tag" data-daily="mod-tag"></span>
        </div>
        <h3 class="daily-mod-title" data-daily="mod-title"></h3>
        <p class="daily-mod-desc" data-daily="mod-desc"></p>
      </section>

      <div class="daily-actions">
        <button type="button" class="daily-btn daily-btn-primary daily-btn-start">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z"/>
          </svg>
          <span data-daily="start-text"></span>
        </button>
        <button type="button" class="daily-btn daily-btn-secondary daily-btn-copy">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2"/>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
          <span data-daily="copy-text"></span>
        </button>
      </div>

      <footer class="daily-foot">
        <p class="daily-hint"></p>
      </footer>
    </div>
  `;

  overlayRoot.addEventListener('click', (e) => {
    if (e.target && e.target.closest('[data-daily-close]')) {
      closeDailyChallenge();
    }
  });
  overlayRoot.querySelector('.daily-btn-start').addEventListener('click', handleStartClick);
  overlayRoot.querySelector('.daily-btn-copy').addEventListener('click', handleCopyClick);

  onLangChange(() => {
    if (dailyOpen && overlayRoot) renderModal();
  });
}

/* ---------- open / close / keydown ---------- */

function onModalKeyDown(e) {
  if (!dailyOpen) return;
  if (
    e.key === 'Escape' ||
    ((e.key === 'd' || e.key === 'D') && !e.ctrlKey && !e.metaKey && !e.altKey)
  ) {
    e.preventDefault();
    e.stopPropagation();
    closeDailyChallenge();
  }
}

export function openDailyChallenge() {
  injectCss();
  if (dailyOpen) return;

  lastFocus = document.activeElement;
  ensureModalDom();
  renderModal();

  if (!overlayRoot.isConnected) document.body.appendChild(overlayRoot);
  overlayRoot.hidden = false;
  requestAnimationFrame(() => {
    if (overlayRoot) overlayRoot.classList.add('is-open');
  });
  dailyOpen = true;
  document.addEventListener('keydown', onModalKeyDown, true);

  const panel = overlayRoot.querySelector('.daily-panel');
  if (panel) panel.focus({ preventScroll: true });
}

export function closeDailyChallenge() {
  if (!dailyOpen || !overlayRoot) return;
  dailyOpen = false;
  document.removeEventListener('keydown', onModalKeyDown, true);
  overlayRoot.classList.remove('is-open');
  overlayRoot.hidden = true;
  if (copyResetTimer) {
    clearTimeout(copyResetTimer);
    copyResetTimer = null;
  }
  if (lastFocus && typeof lastFocus.focus === 'function' && lastFocus.isConnected) {
    lastFocus.focus({ preventScroll: true });
  }
  lastFocus = null;
}

export function isDailyChallengeOpen() {
  return dailyOpen;
}

function handleGlobalKeyDown(e) {
  if (e.defaultPrevented) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key !== 'd' && e.key !== 'D') return;
  if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;

  if (dailyOpen) {
    e.preventDefault();
    closeDailyChallenge();
    return;
  }
  if (hasOtherModalOpen()) return;

  e.preventDefault();
  openDailyChallenge();
}

function initDailyChallenge() {
  if (initialized) return;
  initialized = true;
  if (typeof window !== 'undefined') {
    window.__smdgOpenDaily = openDailyChallenge;
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', handleGlobalKeyDown);
  }
}

initDailyChallenge();
