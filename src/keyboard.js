/* ============================================================
   keyboard.js
   Lớp điều khiển bàn phím toàn cục (không xâm lấn):
     - Phím 1 / 2 / 3: chọn phương án trong màn đàm phán (.flt-opt, .neg-opt)
     - Phím Space / Enter: đi tiếp ở các màn có nút Tiếp/Tiếp tục hiển thị
     - Phím ? : mở / đóng bảng trợ giúp phím tắt (Esc để đóng)
     - Phím G : mở Bộ sưu tập Kết thúc (achievements.js)
     - Gắn huy hiệu phím [1] [2] [3] lên các phương án đàm phán
     - Cung cấp window.__smdgHasProgress() cho menu Tiếp tục
   ============================================================ */

import { t, getLang, onLangChange } from './i18n.js';
import { openGallery, isGalleryOpen, closeGallery } from './achievements.js';

const BASE = new URL('.', import.meta.url).href;
const CSS_ID = 'kb-css';

const OPTION_SELECTOR = '.flt-opt, .neg-opt';
const NEXT_SELECTORS = [
  '.story-btn-next',
  '.comms-next',
  '.comms-summary-go',
  '.flt-continue',
];

let helpRoot = null;
let helpOpen = false;
let lastFocus = null;
let initialized = false;

function injectCss() {
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement('link');
  link.id = CSS_ID;
  link.rel = 'stylesheet';
  link.href = BASE + 'css/keyboard.css';
  document.head.appendChild(link);
}

function isEditableTarget(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return !!el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]');
}

function isInteractiveFocused(el) {
  if (!el || el.nodeType !== 1) return false;
  if (isEditableTarget(el)) return true;
  const tag = el.tagName;
  if (tag === 'BUTTON' || tag === 'A') return true;
  return el.getAttribute('role') === 'button';
}

function isVisible(el) {
  if (!el || el.hidden) return false;
  if (el.closest('[hidden]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return el.offsetParent !== null || style.position === 'fixed';
}

/* ---------- gắn huy hiệu [1] [2] [3] lên nút phương án ---------- */

function decorateOptions() {
  const opts = document.querySelectorAll(OPTION_SELECTOR);
  if (!opts.length) return;

  let visibleIdx = 0;
  opts.forEach((btn) => {
    if (!isVisible(btn)) return;
    visibleIdx += 1;
    if (visibleIdx > 3) return;
    const keyNum = String(visibleIdx);

    let badge = btn.querySelector('.kb-keycap');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'kb-keycap';
      badge.setAttribute('aria-hidden', 'true');
      const labelEl = btn.querySelector('.flt-opt-label, .neg-opt-label');
      if (labelEl) {
        labelEl.appendChild(badge);
      } else {
        btn.appendChild(badge);
      }
    }
    const text = `[${keyNum}]`;
    if (badge.textContent !== text) badge.textContent = text;
  });
}

function installOptionObserver() {
  if (typeof MutationObserver === 'undefined' || !document.body) return;
  let scheduled = false;
  const run = () => {
    scheduled = false;
    decorateOptions();
  };
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(run);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden'],
  });
  decorateOptions();
}

/* ---------- bảng trợ giúp phím tắt (?) ---------- */

function paintHelpText() {
  if (!helpRoot) return;
  const q = (sel) => helpRoot.querySelector(sel);
  q('.kb-eyebrow').textContent = t('kb.subtitle');
  q('.kb-title').textContent = t('kb.title');
  q('.kb-close').setAttribute('aria-label', t('kb.close'));
  q('.kb-gallery-btn').textContent = t('kb.openGallery');
  q('.kb-hint').textContent = t('kb.footerHint');

  const rows = [
    [t('kb.opt.key'), t('kb.opt.desc')],
    [t('kb.next.key'), t('kb.next.desc')],
    ['D', getLang() === 'en' ? 'Open Daily Mission Challenge' : 'Mở Thử thách ngày'],
    [t('kb.gallery.key'), t('kb.gallery.desc')],
    ['F', getLang() === 'en' ? 'Toggle fullscreen mode' : 'Bật / tắt chế độ toàn màn hình'],
    [t('kb.help.key'), t('kb.help.desc')],
    [t('kb.esc.key'), t('kb.esc.desc')],
  ];
  const list = q('.kb-list');
  list.innerHTML = '';
  for (const [keyText, descText] of rows) {
    const li = document.createElement('li');
    li.className = 'kb-row';
    const desc = document.createElement('span');
    desc.className = 'kb-desc';
    desc.textContent = descText;
    const kbd = document.createElement('kbd');
    kbd.className = 'kb-kbd';
    kbd.textContent = keyText;
    li.append(desc, kbd);
    list.appendChild(li);
  }
}

export function openHelp() {
  injectCss();
  if (helpOpen) return;
  if (isGalleryOpen()) closeGallery();

  lastFocus = document.activeElement;
  if (!helpRoot) {
    helpRoot = document.createElement('div');
    helpRoot.className = 'kb-overlay';
    helpRoot.setAttribute('role', 'dialog');
    helpRoot.setAttribute('aria-modal', 'true');
    helpRoot.setAttribute('aria-labelledby', 'kb-help-title');
    helpRoot.innerHTML = `
      <div class="kb-backdrop" data-kb-close></div>
      <div class="kb-panel" tabindex="-1">
        <header class="kb-head">
          <div>
            <p class="kb-eyebrow"></p>
            <h2 class="kb-title" id="kb-help-title"></h2>
          </div>
          <button type="button" class="kb-close" data-kb-close>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </header>
        <ul class="kb-list"></ul>
        <footer class="kb-foot">
          <button type="button" class="kb-gallery-btn"></button>
          <p class="kb-hint"></p>
        </footer>
      </div>
    `;
    helpRoot.addEventListener('click', (e) => {
      if (e.target && e.target.closest('[data-kb-close]')) closeHelp();
    });
    helpRoot.querySelector('.kb-gallery-btn').addEventListener('click', () => {
      closeHelp();
      openGallery();
    });
    onLangChange(() => {
      if (helpRoot) paintHelpText();
    });
  }

  paintHelpText();
  if (!helpRoot.isConnected) document.body.appendChild(helpRoot);
  helpRoot.hidden = false;
  requestAnimationFrame(() => {
    if (helpRoot) helpRoot.classList.add('is-open');
  });
  helpOpen = true;
  const panel = helpRoot.querySelector('.kb-panel');
  if (panel) panel.focus({ preventScroll: true });
}

export function closeHelp() {
  if (!helpOpen || !helpRoot) return;
  helpOpen = false;
  helpRoot.classList.remove('is-open');
  helpRoot.hidden = true;
  if (lastFocus && typeof lastFocus.focus === 'function' && lastFocus.isConnected) {
    lastFocus.focus({ preventScroll: true });
  }
  lastFocus = null;
}

export function toggleHelp() {
  if (helpOpen) closeHelp();
  else openHelp();
}

/* ---------- xử lý phím toàn cục ---------- */

function handleKeyDown(e) {
  if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;

  if (helpOpen) {
    if (e.key === 'Escape' || e.key === '?') {
      e.preventDefault();
      closeHelp();
    } else if ((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      closeHelp();
      openGallery();
    }
    return;
  }

  if (isGalleryOpen()) return;

  if (e.key === '?') {
    e.preventDefault();
    openHelp();
    return;
  }

  if ((e.key === 'g' || e.key === 'G') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    openGallery();
    return;
  }

  if (e.defaultPrevented) return;

  if (e.key === '1' || e.key === '2' || e.key === '3') {
    const idx = Number(e.key) - 1;
    const visibleOpts = Array.from(document.querySelectorAll(OPTION_SELECTOR))
      .filter((el) => isVisible(el) && !el.disabled);
    if (visibleOpts[idx]) {
      e.preventDefault();
      visibleOpts[idx].click();
    }
    return;
  }

  if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Enter') {
    const active = document.activeElement;
    for (const sel of NEXT_SELECTORS) {
      const btn = document.querySelector(sel);
      if (!btn || btn.disabled || !isVisible(btn)) continue;
      if (isInteractiveFocused(active) && active !== btn) return;
      e.preventDefault();
      btn.click();
      return;
    }
  }
}

/* ---------- kiểm tra tiến trình cho menu Tiếp tục (Task 3) ---------- */

export function hasProgress() {
  try {
    const rawSave = localStorage.getItem('smdg.save');
    if (rawSave) {
      const rec = JSON.parse(rawSave);
      if (rec && typeof rec === 'object' && Number(rec.version) === 1 && rec.data) {
        return true;
      }
    }
    if (localStorage.getItem('smdg.stage1Done') === '1') return true;
    if (localStorage.getItem('smdg.signal') === '1') return true;
    if (localStorage.getItem('smdg.stats')) return true;
  } catch {
    return false;
  }
  return false;
}

export function initKeyboard() {
  if (initialized) return;
  initialized = true;
  injectCss();
  document.addEventListener('keydown', handleKeyDown);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installOptionObserver, { once: true });
  } else {
    installOptionObserver();
  }
  if (typeof window !== 'undefined') {
    window.__smdgHasProgress = hasProgress;
  }
}

initKeyboard();
