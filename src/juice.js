/* ============================================================
   juice.js
   Lớp Game Juice nhẹ:
     - showToast(message, type = 'info') — thông báo NASA telemetry
       (info | ok | warn | fail), tự ẩn sau 3,2 giây.
     - triggerShake(intensity = 'sm') — rung màn hình nhẹ (sm | md),
       tự tắt khi bật motion-off hoặc prefers-reduced-motion.
   Tự nạp css/juice.css và gắn window.__smdgToast / window.__smdgShake.
   ============================================================ */

const CSS_ID = 'juice-css';
const STACK_ID = 'juice-toast-stack';
const TOAST_MS = 3200;
const LEAVE_MS = 180;
const MAX_TOASTS = 3;
const VALID_TYPES = new Set(['info', 'ok', 'warn', 'fail']);

let shakeTimer = 0;

function injectCss() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement('link');
  link.id = CSS_ID;
  link.rel = 'stylesheet';
  link.href = new URL('./css/juice.css', import.meta.url).href;
  document.head.appendChild(link);
}

function isMotionReduced() {
  if (typeof document === 'undefined') return true;
  if (document.documentElement.classList.contains('motion-off')) return true;
  return Boolean(
    typeof window !== 'undefined'
    && window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function ensureToastStack() {
  let stack = document.getElementById(STACK_ID);
  if (!stack) {
    stack = document.createElement('div');
    stack.id = STACK_ID;
    stack.className = 'juice-toast-stack';
    stack.setAttribute('aria-live', 'polite');
    stack.setAttribute('aria-relevant', 'additions');
    document.body.appendChild(stack);
  }
  return stack;
}

/* Hiển thị thanh thông báo telemetry gọn, tự đóng sau 3,2 giây. */
export function showToast(message, type = 'info') {
  if (typeof document === 'undefined' || !document.body) return null;
  const text = String(message ?? '').trim();
  if (!text) return null;

  injectCss();
  const safeType = VALID_TYPES.has(type) ? type : 'info';
  const stack = ensureToastStack();

  while (stack.children.length >= MAX_TOASTS) {
    stack.firstElementChild.remove();
  }

  const toast = document.createElement('div');
  toast.className = `juice-toast juice-toast--${safeType}`;
  toast.setAttribute('role', 'status');

  const dot = document.createElement('span');
  dot.className = 'juice-toast-dot';
  dot.setAttribute('aria-hidden', 'true');

  const msg = document.createElement('span');
  msg.className = 'juice-toast-msg';
  msg.textContent = text;

  toast.append(dot, msg);
  stack.appendChild(toast);

  const dismiss = () => {
    if (!toast.isConnected) return;
    if (isMotionReduced()) {
      toast.remove();
      return;
    }
    toast.classList.add('is-leaving');
    window.setTimeout(() => {
      toast.remove();
    }, LEAVE_MS);
  };

  window.setTimeout(dismiss, TOAST_MS);
  return toast;
}

/* Rung màn hình nhẹ cho va chạm / cảnh báo (tắt hoàn toàn nếu giảm chuyển động). */
export function triggerShake(intensity = 'sm') {
  if (typeof document === 'undefined' || !document.body) return;
  if (isMotionReduced()) return;

  injectCss();
  const isMd = intensity === 'md';
  const cls = isMd ? 'juice-shake-md' : 'juice-shake-sm';
  const dur = isMd ? 280 : 180;

  if (shakeTimer) {
    window.clearTimeout(shakeTimer);
    shakeTimer = 0;
  }

  document.body.classList.remove('juice-shake-sm', 'juice-shake-md');
  void document.body.offsetWidth;
  document.body.classList.add(cls);

  shakeTimer = window.setTimeout(() => {
    document.body.classList.remove('juice-shake-sm', 'juice-shake-md');
    shakeTimer = 0;
  }, dur + 20);
}

injectCss();

if (typeof window !== 'undefined') {
  window.__smdgToast = showToast;
  window.__smdgShake = triggerShake;

  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('.cm4-launch-btn:not(:disabled), .fg-launch-btn:not(:disabled)') : null;
      if (btn) triggerShake('md');
    }, true);

    if (typeof MutationObserver !== 'undefined' && document.body) {
      const obs = new MutationObserver((muts) => {
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n && n.nodeType === 1 && n.classList && n.classList.contains('ending-root')) {
              triggerShake('md');
              return;
            }
          }
        }
      });
      obs.observe(document.body, { childList: true });
    }
  }
}
