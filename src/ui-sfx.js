/* ============================================================
   ui-sfx.js
   Bộ tổng hợp âm thanh UI xúc giác bằng Web Audio API thuần.
   Không dùng file audio ngoài, khởi tạo AudioContext lười sau
   khi âm thanh đã được mở khoá bởi tương tác đầu tiên của người chơi.
   ============================================================ */

import { isAudioUnlocked } from './audio.js';
import { getSettings } from './settings.js';

const HOVER_SELECTOR = [
  '.mbtn:not(:disabled)',
  '.base-card:not(.is-locked)',
  '.p2-btn-primary:not(:disabled)',
  '.menu-util-btn',
  '.flt-opt',
  '.neg-opt',
].join(', ');

const LOCKED_SELECTOR = '.is-locked, [aria-disabled="true"], button:disabled';
const CONFIRM_SELECTOR = '.mbtn-start, .p2-btn-primary:not(:disabled), .te-sum-restart';
const HOVER_THROTTLE_MS = 55;

let audioCtx = null;
let initialized = false;
let lastHoverAt = 0;

function getAudioContext() {
  if (!isAudioUnlocked()) return null;
  const s = getSettings();
  if (!s || !s.sfx) return null;
  const vol = Math.max(0, Math.min(100, Number(s.volume) || 0)) / 100;
  if (vol <= 0) return null;

  try {
    if (!audioCtx) {
      const Ctx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    if (audioCtx.state === 'closed') return null;
    return { ctx: audioCtx, vol };
  } catch {
    return null;
  }
}

function playTone(ctx, {
  type = 'sine',
  freqStart = 880,
  freqEnd = freqStart,
  startOffset = 0,
  duration = 0.06,
  gain = 0.08,
  attack = 0.004,
}) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }

  const peak = Math.max(0.0002, gain);
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(peak, now + Math.min(attack, duration * 0.4));
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.015);
}

/* Tiếng chạm rất nhẹ, ngắn kiểu bảng điều khiển công nghệ cao. */
export function playUiHover() {
  const ready = getAudioContext();
  if (!ready) return;
  try {
    playTone(ready.ctx, {
      type: 'triangle',
      freqStart: 1280,
      freqEnd: 1620,
      duration: 0.028,
      gain: ready.vol * 0.055,
      attack: 0.003,
    });
  } catch { /* bỏ qua */ }
}

/* Tiếng xác nhận 2 nốt tăng dần kiểu tín hiệu NASA telemetry. */
export function playUiConfirm() {
  const ready = getAudioContext();
  if (!ready) return;
  try {
    playTone(ready.ctx, {
      type: 'sine',
      freqStart: 660,
      freqEnd: 660,
      startOffset: 0,
      duration: 0.085,
      gain: ready.vol * 0.12,
      attack: 0.005,
    });
    playTone(ready.ctx, {
      type: 'sine',
      freqStart: 990,
      freqEnd: 990,
      startOffset: 0.055,
      duration: 0.14,
      gain: ready.vol * 0.14,
      attack: 0.005,
    });
    playTone(ready.ctx, {
      type: 'triangle',
      freqStart: 1980,
      freqEnd: 1980,
      startOffset: 0.055,
      duration: 0.09,
      gain: ready.vol * 0.025,
      attack: 0.004,
    });
  } catch { /* bỏ qua */ }
}

/* Tiếng gạt công tắc bật/tắt (checkbox, radio). */
export function playUiToggle(checked = true) {
  const ready = getAudioContext();
  if (!ready) return;
  try {
    if (checked) {
      playTone(ready.ctx, {
        type: 'sine',
        freqStart: 520,
        freqEnd: 780,
        duration: 0.055,
        gain: ready.vol * 0.1,
        attack: 0.004,
      });
    } else {
      playTone(ready.ctx, {
        type: 'sine',
        freqStart: 680,
        freqEnd: 440,
        duration: 0.055,
        gain: ready.vol * 0.09,
        attack: 0.004,
      });
    }
  } catch { /* bỏ qua */ }
}

/* Tiếng trầm nghẹn khi bấm vào mục bị khoá hoặc vô hiệu. */
export function playUiLocked() {
  const ready = getAudioContext();
  if (!ready) return;
  try {
    playTone(ready.ctx, {
      type: 'sine',
      freqStart: 145,
      freqEnd: 82,
      duration: 0.12,
      gain: ready.vol * 0.14,
      attack: 0.005,
    });
  } catch { /* bỏ qua */ }
}

/* Tiếng mở / đóng hộp thoại hoặc bảng điều khiển phụ. */
export function playUiModal(open = true) {
  const ready = getAudioContext();
  if (!ready) return;
  try {
    playTone(ready.ctx, {
      type: 'sine',
      freqStart: open ? 420 : 560,
      freqEnd: open ? 620 : 360,
      duration: open ? 0.095 : 0.085,
      gain: ready.vol * (open ? 0.08 : 0.07),
      attack: 0.006,
    });
  } catch { /* bỏ qua */ }
}

/* Gắn lắng nghe sự kiện uỷ quyền nhẹ lên document (gọi nhiều lần an toàn). */
export function initUiSfx() {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  document.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = e.target;
    if (!el || el.nodeType !== 1 || typeof el.matches !== 'function') return;
    if (!el.matches(HOVER_SELECTOR)) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastHoverAt < HOVER_THROTTLE_MS) return;
    lastHoverAt = now;
    playUiHover();
  }, true);

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el || el.nodeType !== 1 || el.tagName !== 'INPUT') return;
    if (el.type === 'checkbox' || el.type === 'radio') {
      playUiToggle(Boolean(el.checked));
    }
  });

  document.addEventListener('click', (e) => {
    const el = e.target;
    if (!el || el.nodeType !== 1 || typeof el.closest !== 'function') return;

    if (el.closest(LOCKED_SELECTOR)) {
      playUiLocked();
      return;
    }

    if (el.closest(CONFIRM_SELECTOR)) {
      playUiConfirm();
    }
  });
}

initUiSfx();
