/* ============================================================
   achievements.js
   Lưu trữ và hiển thị Bộ sưu tập Kết thúc (9 kết cục: 8 kết thúc
   thua + True Ending) dưới khoá localStorage 'smdg.endings'.
   ============================================================ */

import { t, getLang, onLangChange } from './i18n.js';

const BASE = new URL('.', import.meta.url).href;
const CSS_ID = 'ach-css';
const STORAGE_KEY = 'smdg.endings';

const GRADE_RANK = { S: 3, A: 2, B: 1 };

export const ENDINGS_CATALOG = [
  { id: 'hypoxia', phase: 1, art: 'assets/art/ending_hypoxia.webp', titleVi: 'Hết oxy', titleEn: 'Out of oxygen' },
  { id: 'dehydration', phase: 1, art: 'assets/art/ending_dehydration.webp', titleVi: 'Hết nước', titleEn: 'Out of water' },
  { id: 'starvation', phase: 1, art: 'assets/art/ending_starvation.webp', titleVi: 'Hết lương thực', titleEn: 'Out of food' },
  { id: 'blackout', phase: 1, art: 'assets/art/ending_blackout.webp', titleVi: 'Mất điện', titleEn: 'Total blackout' },
  { id: 'orbit_miss', phase: 2, art: 'assets/art/ending_orbit_miss.webp', titleVi: 'Trượt quỹ đạo', titleEn: 'Orbit missed' },
  { id: 'mutiny', phase: 2, art: 'assets/art/ending_mutiny.webp', titleVi: 'Binh biến', titleEn: 'Mutiny' },
  { id: 'comms_lost', phase: 2, art: 'assets/art/ending_comms_lost.webp', titleVi: 'Mất liên lạc', titleEn: 'Comms lost' },
  { id: 'edl_crash', phase: 2, art: 'assets/art/ending_edl_crash.webp', titleVi: 'Hạ cánh thất bại', titleEn: 'Landing failed' },
  { id: 'true_ending', phase: 'true', art: 'assets/art/true-ending-08.webp', titleVi: 'Giải cứu thành công', titleEn: 'Mission Accomplished' },
];

let overlayRoot = null;
let galleryOpen = false;
let lastFocus = null;

function injectCss() {
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement('link');
  link.id = CSS_ID;
  link.rel = 'stylesheet';
  link.href = BASE + 'css/achievements.css';
  document.head.appendChild(link);
}

export function getUnlockedEndings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string');
  } catch {
    return [];
  }
}

function saveUnlockedEndings(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

function betterGrade(prev, next) {
  if (!next) return prev || null;
  if (!prev) return next;
  return (GRADE_RANK[next] || 0) > (GRADE_RANK[prev] || 0) ? next : prev;
}

export function recordEnding(id, { grade = null } = {}) {
  if (!id || typeof id !== 'string') return false;
  const list = getUnlockedEndings();
  const now = new Date().toISOString();
  const existing = list.find((item) => item.id === id);

  if (existing) {
    const best = betterGrade(existing.grade, grade);
    if (best !== existing.grade) {
      existing.grade = best;
      existing.unlockedAt = existing.unlockedAt || now;
      saveUnlockedEndings(list);
    }
    return true;
  }

  list.push({
    id,
    grade: grade || null,
    unlockedAt: now,
  });
  const saved = saveUnlockedEndings(list);
  if (typeof window !== 'undefined' && typeof window.__smdgToast === 'function') {
    const def = ENDINGS_CATALOG.find((e) => e.id === id);
    const isEn = typeof getLang === 'function' && getLang() === 'en';
    const label = def ? (isEn ? def.titleEn : def.titleVi) : id;
    const msg = isEn
      ? `Ending unlocked (${list.length}/${ENDINGS_CATALOG.length}): ${label}`
      : `Mở khóa kết thúc (${list.length}/${ENDINGS_CATALOG.length}): ${label}`;
    window.__smdgToast(msg, id === 'true_ending' ? 'ok' : 'info');
  }
  if (id === 'true_ending') {
    try {
      const today = new Date();
      const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const seedStr = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
      if (localStorage.getItem('smdg.dailySeed') === seedStr) {
        const daily = JSON.parse(localStorage.getItem('smdg.daily') || '{}');
        const completed = Array.isArray(daily.completedDates) ? daily.completedDates : [];
        if (!completed.includes(dateStr)) completed.push(dateStr);
        daily.completedDates = completed;
        daily.bestByDate = daily.bestByDate || {};
        if (grade) daily.bestByDate[dateStr] = betterGrade(daily.bestByDate[dateStr], grade);
        localStorage.setItem('smdg.daily', JSON.stringify(daily));
      }
    } catch { /* ignore */ }
  }
  return saved;
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(getLang() === 'en' ? 'en-US' : 'vi-VN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

function phaseLabel(phase) {
  if (phase === 'true') return t('ach.trueEnding');
  if (phase === 2) return t('ach.phase2');
  return t('ach.phase1');
}

function renderGallery() {
  if (!overlayRoot) return;
  const unlocked = getUnlockedEndings();
  const byId = new Map(unlocked.map((u) => [u.id, u]));
  const lang = getLang();

  overlayRoot.querySelector('.ach-eyebrow').textContent = t('ach.subtitle');
  overlayRoot.querySelector('.ach-title').textContent = t('ach.title');
  overlayRoot.querySelector('.ach-close').setAttribute('aria-label', t('ach.close'));
  overlayRoot.querySelector('.ach-counter').textContent =
    `${t('ach.progress')}: ${byId.size} / ${ENDINGS_CATALOG.length}`;
  overlayRoot.querySelector('.ach-hint').textContent = t('ach.footerHint');

  const grid = overlayRoot.querySelector('.ach-grid');
  grid.innerHTML = '';

  for (const spec of ENDINGS_CATALOG) {
    const record = byId.get(spec.id);
    const isUnlocked = !!record;

    const card = document.createElement('article');
    card.className = 'ach-card ' + (isUnlocked ? 'is-unlocked' : 'is-locked');
    card.dataset.endingId = spec.id;

    const thumb = document.createElement('div');
    thumb.className = 'ach-thumb';

    const img = document.createElement('img');
    img.className = 'ach-img';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = BASE + spec.art;
    img.alt = isUnlocked ? (lang === 'en' ? spec.titleEn : spec.titleVi) : t('ach.lockedTitle');
    thumb.appendChild(img);

    if (!isUnlocked) {
      const sil = document.createElement('div');
      sil.className = 'ach-silhouette';
      sil.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
      thumb.appendChild(sil);
    } else if (record.grade) {
      const badge = document.createElement('span');
      badge.className = 'ach-grade';
      badge.textContent = `${t('ach.grade')} ${record.grade}`;
      thumb.appendChild(badge);
    }

    const body = document.createElement('div');
    body.className = 'ach-body';

    const meta = document.createElement('div');
    meta.className = 'ach-meta';
    meta.textContent = phaseLabel(spec.phase);

    const title = document.createElement('h3');
    title.className = 'ach-card-title';
    title.textContent = isUnlocked
      ? (lang === 'en' ? spec.titleEn : spec.titleVi)
      : t('ach.lockedTitle');

    const dateEl = document.createElement('p');
    dateEl.className = 'ach-date';
    dateEl.textContent = isUnlocked
      ? formatDate(record.unlockedAt)
      : t('ach.lockedHint');

    body.append(meta, title, dateEl);
    card.append(thumb, body);
    grid.appendChild(card);
  }
}

function onGalleryKeyDown(e) {
  if (!galleryOpen) return;
  if (e.key === 'Escape' || ((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey && !e.altKey)) {
    e.preventDefault();
    e.stopPropagation();
    closeGallery();
  }
}

export function openGallery() {
  injectCss();
  if (galleryOpen) return;

  lastFocus = document.activeElement;
  if (!overlayRoot) {
    overlayRoot = document.createElement('div');
    overlayRoot.className = 'ach-overlay';
    overlayRoot.setAttribute('role', 'dialog');
    overlayRoot.setAttribute('aria-modal', 'true');
    overlayRoot.setAttribute('aria-labelledby', 'ach-gallery-title');
    overlayRoot.innerHTML = `
      <div class="ach-backdrop" data-ach-close></div>
      <div class="ach-panel" tabindex="-1">
        <header class="ach-head">
          <div>
            <p class="ach-eyebrow"></p>
            <h2 class="ach-title" id="ach-gallery-title"></h2>
          </div>
          <div class="ach-head-right">
            <span class="ach-counter"></span>
            <button type="button" class="ach-close" data-ach-close>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </header>
        <div class="ach-grid"></div>
        <footer class="ach-foot">
          <p class="ach-hint"></p>
        </footer>
      </div>
    `;
    overlayRoot.addEventListener('click', (e) => {
      if (e.target && e.target.closest('[data-ach-close]')) closeGallery();
    });
    onLangChange(() => {
      if (galleryOpen && overlayRoot) renderGallery();
    });
  }

  renderGallery();
  if (!overlayRoot.isConnected) document.body.appendChild(overlayRoot);
  overlayRoot.hidden = false;
  requestAnimationFrame(() => {
    if (overlayRoot) overlayRoot.classList.add('is-open');
  });
  galleryOpen = true;
  document.addEventListener('keydown', onGalleryKeyDown, true);
  const panel = overlayRoot.querySelector('.ach-panel');
  if (panel) panel.focus({ preventScroll: true });
}

export function closeGallery() {
  if (!galleryOpen || !overlayRoot) return;
  galleryOpen = false;
  document.removeEventListener('keydown', onGalleryKeyDown, true);
  overlayRoot.classList.remove('is-open');
  overlayRoot.hidden = true;
  if (lastFocus && typeof lastFocus.focus === 'function' && lastFocus.isConnected) {
    lastFocus.focus({ preventScroll: true });
  }
  lastFocus = null;
}

export function isGalleryOpen() {
  return galleryOpen;
}
