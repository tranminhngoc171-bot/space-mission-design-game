/* ============================================================
   pwa.js — Đăng ký Service Worker an toàn cho cả / và /nasa
   ============================================================ */

export function registerPWA() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const isLocalhost =
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1' ||
    location.hostname === '[::1]';
  const isSecure = location.protocol === 'https:' || isLocalhost;
  if (!isSecure) return;

  const params = new URLSearchParams(location.search);
  const forceSwOnLocal = params.has('sw');
  if (location.search.includes('?nosw') || params.has('nosw') || (isLocalhost && !forceSwOnLocal)) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.unregister());
    }).catch(() => {});
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys.filter((k) => k.startsWith('abandonn-')).forEach((k) => caches.delete(k));
      }).catch(() => {});
    }
    return;
  }

  const swUrl = new URL('./sw.js', import.meta.url).href;
  const scopeUrl = new URL('./', import.meta.url).href;

  const doRegister = () => {
    navigator.serviceWorker.register(swUrl, { scope: scopeUrl }).catch((err) => {
      console.warn('[pwa] Không thể đăng ký Service Worker:', err);
    });
  };

  if (document.readyState === 'complete') {
    doRegister();
  } else {
    window.addEventListener('load', doRegister, { once: true });
  }
}

registerPWA();
