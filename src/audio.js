/* ============================================================
   audio.js
   Nhạc nền và hiệu ứng âm thanh.

   Trình duyệt chặn phát âm thanh trước khi người dùng bấm gì đó,
   nên nhạc chỉ thật sự nổi lên sau lần bấm đầu tiên. Đây là quy
   định của trình duyệt, không phải lỗi.

   File nằm trong src/assets/audio/:
     ambient.mp3   nhạc nền, lặp vô hạn
     click.mp3     tiếng bấm, phát ngắn, không lặp
   ============================================================ */

import { getSettings, onSettingsChange } from './settings.js';

/* Lấy base từ URL của chính file module này, KHÔNG dùng location.href.
   location.href khi trang ở /nasa mà không có dấu chéo cuối sẽ cho ra
   gốc site (https://site/), làm mọi đường dẫn audio thành
   https://site/assets/... và 404. import.meta.url luôn trỏ đúng vào
   file này nên new URL('.', ...) luôn ra đúng thư mục chứa nó. */
const BASE = new URL('.', import.meta.url).href;

const probe = typeof Audio !== 'undefined' ? new Audio() : null;
const MUSIC_EXT = probe && probe.canPlayType && probe.canPlayType('audio/ogg; codecs="opus"') ? 'ogg' : 'mp3';

const TRACKS = {
  theme: BASE + 'assets/audio/music/theme.' + MUSIC_EXT,
  mars: BASE + 'assets/audio/music/mars.' + MUSIC_EXT,
  tension: BASE + 'assets/audio/music/tension.' + MUSIC_EXT,
};

const SRC = {
  music: TRACKS.theme,
  click: BASE + 'assets/audio/click.mp3',
};

let musicEl = null;
let clickEl = null;
let unlocked = false;
let lastClick = 0;
let currentTrack = 'theme';
let fadeRaf = 0;
let fadeGain = 1;

/* Trả về trạng thái đã mở khoá âm thanh sau tương tác đầu của người dùng. */
export function isAudioUnlocked() {
  return unlocked;
}

/* Đăng ký bắt lần tương tác đầu tiên để mở khoá âm thanh. */
export function initAudio() {
  if (!musicEl) {
    musicEl = new Audio(SRC.music);
    musicEl.loop = true;
    musicEl.preload = 'none';
    musicEl.volume = vol();
  }
  if (!clickEl) {
    clickEl = new Audio(SRC.click);
    clickEl.preload = 'auto';
    clickEl.volume = Math.min(1, vol() * 0.9);
  }

  const unlock = () => {
    unlocked = true;
    sync();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: false });
  window.addEventListener('keydown', unlock, { once: false });

  onSettingsChange(sync);
  sync();
}

function vol() {
  const v = getSettings().volume;
  return Math.max(0, Math.min(100, v)) / 100;
}

/* Áp cài đặt hiện tại lên các phần tử âm thanh. */
export function sync() {
  if (!musicEl) return;
  const s = getSettings();

  musicEl.volume = vol() * musicScale * fadeGain;
  if (clickEl) clickEl.volume = Math.min(1, vol() * 0.9);

  const wantMusic = s.music && unlocked;
  if (wantMusic && musicEl.paused) {
    musicEl.play().catch(() => { /* trình duyệt từ chối, sẽ thử lại lần sau */ });
  } else if (!wantMusic && !musicEl.paused) {
    musicEl.pause();
  }
}

/* Chuyển bài nhạc nền theo màn chơi (theme | mars | tension) với crossfade mượt. */
export function getMusicTrack() {
  return currentTrack;
}

export function setMusicTrack(name, { fadeMs = 700 } = {}) {
  if (!TRACKS[name] || name === currentTrack) return;
  currentTrack = name;
  if (!musicEl) return;

  const targetSrc = TRACKS[name];
  const reduceMotion = typeof document !== 'undefined'
    && (document.documentElement.classList.contains('motion-off')
      || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));

  const switchNow = () => {
    fadeGain = 1;
    musicEl.src = targetSrc;
    musicEl.load();
    sync();
  };

  if (reduceMotion || fadeMs <= 0 || !unlocked || !getSettings().music || musicEl.paused) {
    if (fadeRaf) cancelAnimationFrame(fadeRaf);
    switchNow();
    return;
  }

  if (fadeRaf) cancelAnimationFrame(fadeRaf);
  const half = Math.max(120, fadeMs / 2);
  const t0 = performance.now();
  let switched = false;

  const tick = (now) => {
    const elapsed = now - t0;
    if (!switched) {
      fadeGain = Math.max(0, 1 - elapsed / half);
      musicEl.volume = vol() * musicScale * fadeGain;
      if (elapsed >= half) {
        switched = true;
        musicEl.src = targetSrc;
        musicEl.load();
        musicEl.play().catch(() => {});
      }
      fadeRaf = requestAnimationFrame(tick);
    } else {
      const inElapsed = elapsed - half;
      fadeGain = Math.min(1, inElapsed / half);
      musicEl.volume = vol() * musicScale * fadeGain;
      if (inElapsed < half) {
        fadeRaf = requestAnimationFrame(tick);
      } else {
        fadeGain = 1;
        fadeRaf = 0;
        sync();
      }
    }
  };
  fadeRaf = requestAnimationFrame(tick);
}

/* Gọi ở mỗi lần bấm nút hợp lệ. Chặn phát dồn khi bấm nhanh. */
export function playClick() {
  const s = getSettings();
  if (!s.sfx || !clickEl || !unlocked) return;
  const now = performance.now();
  if (now - lastClick < 60) return;   // 60ms, tránh chồng tiếng
  lastClick = now;
  try {
    clickEl.currentTime = 0;
    clickEl.play().catch(() => {});
  } catch { /* bỏ qua */ }
}

/* Hạ nhạc nền xuống một phần của âm lượng hiện tại, dùng khi mở màn
   kết thúc thua: tiếng báo tử phải nghe rõ, nhạc không được đè lên.
   Trả về hàm khôi phục mức cũ, để nơi gọi gọi khi đóng màn.

   Vì sao đặt ở đây chứ không ở endings.js: chỉ audio.js được giữ phần
   tử nhạc nền. Tạo một Audio mới ở file khác là hai luồng nhạc chồng
   nhau, và lần sau sync() lại kéo âm lượng về mức cũ giữa lúc màn kết
   thúc đang mở. */
let musicScale = 1;

export function clampMusicVolume(scale) {
  const s = Number(scale);
  if (!Number.isFinite(s) || s < 0 || s > 1) return () => {};
  const prev = musicScale;
  musicScale = s;
  if (musicEl) musicEl.volume = vol() * musicScale * fadeGain;
  return () => {
    musicScale = prev;
    if (musicEl) musicEl.volume = vol() * musicScale * fadeGain;
  };
}

/* Gắn tiếng bấm cho mọi nút trong một vùng. */
export function bindClickSounds(root = document) {
  root.querySelectorAll('button, .story-btn, .settings-tab').forEach((btn) => {
    if (btn.dataset.clickBound) return;
    btn.dataset.clickBound = '1';
    btn.addEventListener('click', playClick);
  });
}
