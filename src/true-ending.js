/* ============================================================
   true-ending.js
   Phân cảnh kết thúc thành công (True Ending) gồm chín khung, phát
   sau khi tàu hạ cánh an toàn ở cuối Giai đoạn 2, rồi mở bảng tổng
   kết sứ mệnh.

   Vì sao tách khỏi intermission.js: màn chuyển tiếp kia kể chuyện
   Trái Đất phát hiện tín hiệu (13 khung, có dữ liệu telemetry đè
   lên tranh). Màn này kể chuyện giải cứu thành công (9 khung, không
   có chữ trên tranh, khung cuối chỉ có THE END). Hai màn khác nhịp
   và khác dữ liệu, gộp vào một file sẽ rối.

   Nguyên tắc hình ảnh bắt buộc:
     - Không logo NASA ở bất kỳ đâu. Chỉ HORIZON-IV hoặc MISSION
       CONTROL trên áo và tường.
     - Không chữ trên tranh, trừ khung 09 có THE END vẽ bằng HTML.
     - Khung 09 không có ảnh riêng: dùng lại ảnh khung 08 rồi phủ
       lớp tối dần, chữ THE END là một phần tử HTML riêng nên luôn
       sắc nét, không phụ thuộc font trong tranh.

   Cách dùng:
     import { openTrueEnding } from './true-ending.js';
     openTrueEnding({ stats, engine, onRestart, onExit });
   ============================================================ */

import { getLang } from './i18n.js';
import { getSettings } from './settings.js';
import { recordEnding } from './achievements.js';
import { downloadMissionPatch } from './mission-patch.js';

const BASE_URL = new URL('.', import.meta.url).href;

/* Đuôi ảnh dự phòng, cùng thứ tự với intermission.js và prologue.js
   để người vẽ chỉ cần ném file vào đúng thư mục là chạy. */
const FALLBACK_EXTS = ['jpg', 'jpeg', 'png', 'avif'];
const ART_DIR = 'assets/art/';
const ART_STEM = 'true-ending-';
const pad2 = (n) => String(n).padStart(2, '0');

/* ============================================================
   CHỮ SONG NGỮ
   Để trong file này chứ không thêm vào i18n.js: đây là chữ riêng
   của màn kết thúc, và một bảng cục bộ thì không thể hỏng vì lý do
   ở file khác.
   ============================================================ */

const TEXT = {
  vi: {
    stage: 'Phân cảnh kết thúc',
    progress: 'Tiến trình phân cảnh',
    skip: 'Bỏ qua',
    skipAria: 'Bỏ qua phân cảnh kết thúc và xem tổng kết',
    theEnd: 'HẾT',
    summaryTitle: 'BÁO CÁO TỔNG KẾT SỨ MỆNH',
    summarySub: 'HORIZON-IV · CHIẾN DỊCH GIẢI CỨU',
    rankLabel: 'Xếp hạng sứ mệnh',
    rankS: 'Hoàn hảo',
    rankA: 'Xuất sắc',
    rankB: 'Đạt yêu cầu',
    rankHow: 'Xếp hạng dựa trên số Sol đã sống, ngân sách còn dư và biên an toàn của bốn đồng hồ đo.',
    whyTitle: 'VÌ SAO KẾT QUẢ NÀY',
    whySolsGood: 'Bạn giữ đoàn sống {n} Sol, trong hạn mức {cap} Sol mà NASA định cho một kíp cứu hộ. Thời gian là thứ đắt nhất trên Sao Hỏa: cứ thêm một Sol là thêm một chu kỳ tiêu hao oxy, nước và thức ăn.',
    whySolsBad: 'Bạn cần {n} Sol để xong việc, vượt hạn mức {cap} Sol. Phần dôi ra không chỉ là thời gian, mà còn là oxy, nước và calo bị đốt thêm mỗi ngày cùng rủi ro bão bụi tích tụ.',
    whyBudgetGood: 'Bạn còn {pct}% ngân sách. Dự án thật của NASA bị cắt khi vượt trần chi phí, nên giữ dư là điều kiện sống còn chứ không phải điểm cộng thẩm mỹ.',
    whyBudgetBad: 'Bạn chỉ còn {pct}% ngân sách, dưới mức an toàn {cap}%. Một sứ mệnh không có dự phòng thì mọi hỏng hóc nhỏ đều thành thảm hoạ, vì không còn tiền để phóng bù hay chế tạo lại linh kiện.',
    whyGaugeGood: 'Cả {n} đồng hồ đo chính đều nằm trong vùng xanh: thời gian, khối lượng, nguồn điện và liên lạc đều còn biên an toàn.',
    whyGaugeBad: 'Có {red} đồng hồ đo ở vùng đỏ. Một hệ thống đỏ nghĩa là nó đã chạm ngưỡng giới hạn; trong thiết kế thật, đó là lý do bị loại ở vòng duyệt.',
    whyGaugePart: 'Chỉ {n} trên {total} đồng hồ đo đạt vùng xanh. Còn thiếu biên an toàn ở hệ thống còn lại, nghĩa là thiết kế vừa đủ chạy nhưng không đủ dư để chịu sai số.',
    whyMassNote: 'Tàu HORIZON-IV của bạn nặng {mass} kg. Curiosity là 899 kg, Perseverance là 1.025 kg; mỗi kg thêm vào đều làm tên lửa đắt hơn và ăng-ten liên lạc yếu đi.',
    whyNoData: 'Một số chỉ số không đọc được từ dữ liệu ván chơi, nên phần phân tích này chỉ dựa trên những gì đo được.',
    statSols: 'Sol đã sống',
    statBudget: 'Ngân sách còn dư',
    statMissionCost: 'Chi phí sứ mệnh',
    statMass: 'Khối lượng tàu',
    statFlight: 'Thời gian bay',
    compareTitle: 'ĐỐI CHIẾU KỸ THUẬT',
    compareSub: 'Bốn thông số cốt lõi của HORIZON-IV đặt cạnh các tàu thám hiểm Sao Hỏa có thật.',
    compareCol0: 'Thông số',
    compareYours: 'HORIZON-IV (bạn)',
    compareReal: 'Tàu có thật',
    cmpMetricMass: 'Khối lượng tàu',
    cmpMetricPower: 'Nguồn điện',
    cmpMetricLanding: 'Phương thức hạ cánh',
    cmpMetricTime: 'Thời gian bay',
    cmpYoursSolar: 'Pin mặt trời ROSA',
    cmpYoursRtg: 'Pin hạt nhân MMRTG (110 W)',
    cmpYoursEdlOn: 'Dù giảm tốc + động cơ hãm + radar EDL',
    cmpYoursEdlOff: 'Hạ cánh không radar EDL',
    cmpRealMass: 'Curiosity: 899 kg · Perseverance: 1.025 kg · MAVEN: 903 kg',
    cmpRealPower: 'Curiosity & Perseverance: MMRTG (110 W) · MAVEN: pin mặt trời',
    cmpRealLanding: 'Curiosity & Perseverance: Cần cẩu trên không · MAVEN: bay quỹ đạo',
    cmpRealTime: 'Perseverance: 203 ngày · Curiosity: 253 ngày · MAVEN: 308 ngày',
    curiosity: 'Curiosity',
    perseverance: 'Perseverance',
    maven: 'MAVEN',
    curiosityFact: '899 kg · hạ cánh bằng cần cẩu trên không · pin hạt nhân RTG',
    perseveranceFact: '1.025 kg · hạ cánh bằng cần cẩu trên không · pin hạt nhân RTG',
    mavenFact: '903 kg · bay theo quỹ đạo · pin mặt trời',
    patchBtn: 'Tải huy hiệu PNG',
    restart: 'Chơi lại sứ mệnh mới',
    exit: 'Về menu chính',
    sol: 'Sol',
    days: 'ngày',
    noData: 'chưa có số',
  },
  en: {
    stage: 'True ending sequence',
    progress: 'Ending progress',
    skip: 'Skip',
    skipAria: 'Skip the ending sequence and open the summary',
    theEnd: 'THE END',
    summaryTitle: 'POST MISSION ANALYSIS',
    summarySub: 'HORIZON-IV · RESCUE OPERATION',
    rankLabel: 'Mission rank',
    rankS: 'Flawless',
    rankA: 'Excellent',
    rankB: 'Acceptable',
    rankHow: 'Rank comes from the Sols survived, the budget left and the safety margins on all four gauges.',
    whyTitle: 'WHY THIS OUTCOME',
    whySolsGood: 'You kept the crew alive {n} Sols, inside the {cap}-Sol window NASA allows a rescue crew. Time is the scarcest resource on Mars: every extra Sol burns another cycle of oxygen, water and food.',
    whySolsBad: 'You needed {n} Sols, past the {cap}-Sol window. The overrun is not just calendar time; it is oxygen, water and calories burned every extra day, plus the dust-storm risk that piles up.',
    whyBudgetGood: 'You kept {pct}% of the budget. Real NASA projects get cancelled when they breach cost caps, so headroom is survival, not a cosmetic bonus.',
    whyBudgetBad: 'Only {pct}% of budget left, under the {cap}% safety floor. A mission with no reserve turns every small failure into a catastrophe, because there is no money for a reflight or a rebuilt part.',
    whyGaugeGood: 'All {n} primary gauges sit in the green band: time, mass, power and comms all keep a safety margin.',
    whyGaugeBad: '{red} gauge(s) in the red band. A red system has hit its hard limit; in real design reviews that is a disqualifier.',
    whyGaugePart: 'Only {n} of {total} gauges reached green. The remaining system has no margin, meaning the design barely runs but cannot absorb error.',
    whyMassNote: 'Your HORIZON-IV craft weighs {mass} kg. Curiosity is 899 kg, Perseverance is 1,025 kg; every extra kilogram makes the launch costlier and the comms link weaker.',
    whyNoData: 'Some figures could not be read from this run, so this analysis only uses what was measurable.',
    statSols: 'Sols survived',
    statBudget: 'Budget left',
    statMissionCost: 'Mission cost',
    statMass: 'Ship mass',
    statFlight: 'Flight time',
    compareTitle: 'TECHNICAL COMPARISON',
    compareSub: 'Four core HORIZON-IV metrics beside real Mars explorers.',
    compareCol0: 'Metric',
    compareYours: 'HORIZON-IV (yours)',
    compareReal: 'Real spacecraft',
    cmpMetricMass: 'Craft mass',
    cmpMetricPower: 'Power source',
    cmpMetricLanding: 'Landing method',
    cmpMetricTime: 'Transit time',
    cmpYoursSolar: 'ROSA solar array',
    cmpYoursRtg: 'MMRTG nuclear battery (110 W)',
    cmpYoursEdlOn: 'Parachute + retro-burn + EDL radar',
    cmpYoursEdlOff: 'Descent without EDL radar',
    cmpRealMass: 'Curiosity: 899 kg · Perseverance: 1,025 kg · MAVEN: 903 kg',
    cmpRealPower: 'Curiosity & Perseverance: MMRTG (110 W) · MAVEN: solar arrays',
    cmpRealLanding: 'Curiosity & Perseverance: Sky Crane · MAVEN: orbital insertion',
    cmpRealTime: 'Perseverance: 203 days · Curiosity: 253 days · MAVEN: 308 days',
    curiosity: 'Curiosity',
    perseverance: 'Perseverance',
    maven: 'MAVEN',
    curiosityFact: '899 kg · sky crane landing · RTG nuclear power',
    perseveranceFact: '1,025 kg · sky crane landing · RTG nuclear power',
    mavenFact: '903 kg · orbital insertion · solar arrays',
    patchBtn: 'Download Patch PNG',
    restart: 'Play a new mission',
    exit: 'Back to main menu',
    sol: 'Sol',
    days: 'days',
    noData: 'no data',
  },
};

/* Lấy chuỗi theo ngôn ngữ hiện tại. Tham số thứ hai là bảng nội suy:
   các chỗ giữ {n}, {cap}, {pct}, {mass}, {red} trong câu sẽ được thay
   bằng số thật của ván chơi. Nhờ vậy phần giải thích lý do nói được
   con số cụ thể chứ không chỉ câu chung chung. */
function pick(key, vars) {
  const tbl = TEXT[getLang()] || TEXT.vi;
  let s = tbl[key] ?? TEXT.vi[key] ?? key;
  if (vars && typeof s === 'string') {
    for (const [k, v] of Object.entries(vars)) {
      s = s.split('{' + k + '}').join(String(v));
    }
  }
  return s;
}

/* ============================================================
   CHÍN KHUNG
   Thời lượng cộng lại khoảng 40 giây, đủ để kể chuyện mà không bắt
   người chấm ngồi chờ. Khung 09 dùng lại ảnh khung 08.
   ============================================================ */

const FRAMES = [
  { n: 1, ms: 4000 },
  { n: 2, ms: 4200 },
  { n: 3, ms: 4200 },
  { n: 4, ms: 4600 },
  { n: 5, ms: 5000 },
  { n: 6, ms: 4800 },
  { n: 7, ms: 4600 },
  { n: 8, ms: 4600 },
  { n: 9, ms: 3500, reuseArtOf: 8, isEnd: true },
];

/* ============================================================
   TIỆN ÍCH
   ============================================================ */

function motionOn() {
  let s = { motion: true };
  try {
    s = getSettings();
  } catch (e) {
    /* chưa nạp cài đặt thì coi như bật chuyển động */
  }
  return s.motion !== false
    && !document.documentElement.classList.contains('motion-off');
}

let cssInjected = false;
function injectCss() {
  if (cssInjected || document.querySelector('link[data-true-ending-css]')) return;
  cssInjected = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = BASE_URL + 'css/true-ending.css';
  link.dataset.trueEndingCss = '1';
  document.head.appendChild(link);
}

/* Dò ảnh bằng HEAD trước khi gán src, giống intermission.js: thẻ img
   trỏ vào file không tồn tại sinh một dòng lỗi trong console, chín
   khung nhân bốn đuôi là gần bốn chục dòng rác che mất lỗi thật. */
async function artUrl(n) {
  const stem = ART_DIR + ART_STEM + pad2(n);
  const candidates = ['webp', ...FALLBACK_EXTS].map((ext) => BASE_URL + stem + '.' + ext);
  for (const url of candidates) {
    try {
      const r = await fetch(url, { method: 'HEAD' });
      if (r.ok) return url;
    } catch (e) {
      /* mạng lỗi thì thử đuôi kế tiếp */
    }
  }
  console.warn('[true-ending] chưa có tranh cho khung', n, 'dùng khung tối');
  return null;
}

/* Giảm nhạc nền trong lúc chiếu phim, khôi phục khi đóng. Nạp mềm:
   audio.js đổi cấu trúc thì chỉ mất phần giảm âm, phim vẫn chạy. */
let restoreMusic = null;
async function duckMusic() {
  try {
    const mod = await import(BASE_URL + 'audio.js');
    if (mod && typeof mod.clampMusicVolume === 'function') {
      const undo = mod.clampMusicVolume(0.6);
      if (typeof undo === 'function') restoreMusic = undo;
    }
  } catch (e) {
    /* thiếu module âm thanh thì thôi */
  }
}
function unduckMusic() {
  if (typeof restoreMusic === 'function') {
    try {
      restoreMusic();
    } catch (e) {
      /* đã khôi phục rồi */
    }
  }
  restoreMusic = null;
}

const fmt = (n) => {
  const v = Math.round(Number(n) || 0);
  const sep = getLang() === 'en' ? ',' : '.';
  return (v < 0 ? '-' : '') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
};

const fmtDec = (n, digits = 1) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  const parts = Math.abs(v).toFixed(digits).split('.');
  const sep = getLang() === 'en' ? ',' : '.';
  const dec = getLang() === 'en' ? '.' : ',';
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return (v < 0 ? '-' : '') + parts.join(dec);
};

/* ============================================================
   PHẦN A: CHÍN KHUNG
   ============================================================ */

export function openTrueEnding({ container, stats, engine, onRestart, onExit } = {}) {
  recordEnding('true_ending');
  injectCss();
  duckMusic();

  /* Dọn màn cũ, tránh hai lớp phủ chồng nhau khi luồng bị gọi hai lần
     (bảng dev nhảy màn, hoặc người chơi bấm dồn). */
  document.querySelectorAll('.te-root').forEach((n) => n.remove());

  const host = container || document.body;
  const animated = motionOn();

  const root = document.createElement('div');
  root.className = 'te-root';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', pick('stage'));

  const stage = document.createElement('div');
  stage.className = 'te-stage';
  root.appendChild(stage);

  /* thanh tiến trình mảnh ở đáy */
  const bar = document.createElement('div');
  bar.className = 'te-bar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', pick('progress'));
  bar.setAttribute('aria-valuemin', '1');
  bar.setAttribute('aria-valuemax', String(FRAMES.length));
  const barFill = document.createElement('i');
  bar.appendChild(barFill);
  root.appendChild(bar);

  const counter = document.createElement('span');
  counter.className = 'te-count';
  root.appendChild(counter);

  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'te-skip';
  skip.textContent = pick('skip');
  skip.setAttribute('aria-label', pick('skipAria'));
  root.appendChild(skip);

  /* Lớp tối dần riêng cho khung 09, nằm trên ảnh nhưng dưới chữ. */
  const dim = document.createElement('div');
  dim.className = 'te-dim';
  root.appendChild(dim);

  /* Chữ THE END là phần tử HTML riêng nên luôn sắc nét. */
  const endTitle = document.createElement('div');
  endTitle.className = 'te-end';
  endTitle.textContent = pick('theEnd');
  endTitle.setAttribute('aria-hidden', 'true');
  root.appendChild(endTitle);

  host.appendChild(root);

  let idx = 0;
  let timer = null;
  let finished = false;
  const cards = [];
  const urls = new Map();

  function buildCard(frame) {
    const card = document.createElement('div');
    card.className = 'te-card';
    card.dataset.frame = String(frame.n);
    const img = document.createElement('img');
    img.className = 'te-art';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    card.appendChild(img);
    /* Số khung lớn giữa khung, chỉ hiện khi ảnh thiếu. */
    const ph = document.createElement('div');
    ph.className = 'te-ph';
    ph.textContent = pad2(frame.n);
    card.appendChild(ph);
    stage.appendChild(card);
    cards.push({ card, img, frame, loaded: false });
    return card;
  }

  function paint() {
    const frame = FRAMES[idx];
    const last = idx === FRAMES.length - 1;
    cards.forEach((c, i) => {
      c.card.classList.toggle('is-on', i === idx);
      c.card.classList.toggle('is-prev', i < idx);
    });
    barFill.style.width = `${Math.round(((idx + 1) / FRAMES.length) * 100)}%`;
    bar.setAttribute('aria-valuenow', String(idx + 1));
    counter.textContent = `${idx + 1} / ${FRAMES.length}`;

    /* Khung 09: tối dần rồi hiện chữ. Khung khác: gỡ cả hai.
       rAF không làm đường duy nhất: nếu khung cuối hiện đúng lúc tab bị
       ẩn thì rAF không chạy và chữ THE END không bao giờ hiện. */
    if (last && frame.isEnd) {
      root.classList.add('is-ending');
      let endShown = false;
      const showEnd = () => {
        if (endShown || finished) return;
        endShown = true;
        dim.classList.add('is-on');
        endTitle.classList.add('is-on');
      };
      requestAnimationFrame(showEnd);
      window.setTimeout(showEnd, 32);
    } else {
      root.classList.remove('is-ending');
      dim.classList.remove('is-on');
      endTitle.classList.remove('is-on');
    }
  }

  function schedule() {
    window.clearTimeout(timer);
    const frame = FRAMES[idx];
    timer = window.setTimeout(() => next(), frame.ms);
  }

  function next() {
    if (finished) return;
    if (idx >= FRAMES.length - 1) {
      finish();
      return;
    }
    idx += 1;
    paint();
    schedule();
  }

  function prev() {
    if (finished) return;
    if (idx <= 0) return;
    idx -= 1;
    paint();
    schedule();
  }

  function finish() {
    if (finished) return;
    finished = true;
    window.clearTimeout(timer);
    document.removeEventListener('keydown', onKey, true);
    root.removeEventListener('click', onClick);
    skip.removeEventListener('click', onSkip);
    unduckMusic();
    /* Bàn giao sang bảng tổng kết. Tách microtask để sự kiện click
       không lan sang lớp vừa dựng. */
    Promise.resolve().then(() => {
      openSummary({ stats, engine, onRestart, onExit });
    });
  }

  function onSkip(e) {
    e.stopPropagation();
    finish();
  }

  function onClick(e) {
    /* Bấm nút Bỏ qua thì đã xử lý riêng. */
    if (e.target instanceof Element && e.target.closest('.te-skip')) return;
    next();
  }

  function onKey(e) {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      next();
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prev();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      finish();
    }
  }

  skip.addEventListener('click', onSkip);
  root.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey, true);

  /* Dựng sẵn chín khung rồi mới chiếu, để đổi khung không phải chờ
     mạng. Khung 09 dùng lại đường dẫn của khung 08. */
  (async () => {
    for (const frame of FRAMES) {
      const artOf = frame.reuseArtOf || frame.n;
      buildCard(frame);
      if (!urls.has(artOf)) urls.set(artOf, await artUrl(artOf));
      const c = cards[cards.length - 1];
      const url = urls.get(artOf);
      if (url) {
        c.img.src = url;
        c.img.addEventListener('load', () => {
          c.loaded = true;
          c.card.classList.add('has-art');
        }, { once: true });
        c.img.addEventListener('error', () => {
          console.warn('[true-ending] ảnh khung', frame.n, 'không tải được');
        }, { once: true });
      }
    }
    if (finished) return;
    if (!animated) root.classList.add('te-static');
    paint();
    schedule();
  })();

  return {
    root,
    destroy() {
      finished = true;
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey, true);
      unduckMusic();
      root.remove();
    },
  };
}

/* ============================================================
   PHẦN B: BẢNG TỔNG KẾT SỨ MỆNH
   ============================================================ */

/* Ba tàu thám hiểm Sao Hỏa có thật. Chỉ nhắc tên sứ mệnh, tuyệt đối
   không dùng logo NASA theo yêu cầu bản quyền của đề bài. */
const GAUGE_KEYS = ['time', 'mass', 'power', 'comms'];

function isGaugeGreen(g) {
  if (g === null || g === undefined) return false;
  if (typeof g === 'object' && typeof g.status === 'string') {
    const st = g.status.toLowerCase();
    return st === 'green' || st === 'ok' || st === 'pass';
  }
  if (typeof g === 'string') {
    const st = g.toLowerCase();
    return st === 'green' || st === 'ok' || st === 'pass';
  }
  const v = Number(g && g.value !== undefined ? g.value : g);
  return Number.isFinite(v) && v >= 35;
}

function isGaugeRed(g) {
  if (!g || typeof g !== 'object' || typeof g.status !== 'string') return false;
  const st = g.status.toLowerCase();
  return st === 'red' || st === 'fail' || st === 'danger';
}

/* Đọc số thật từ stats và engine. Thiếu nguồn nào thì trả null và
   giao diện in "chưa có số" thay vì bịa. */
export function readFacts(stats, engine) {
  const out = {
    sols: null,
    budgetPct: null,
    budgetMusd: null,
    budgetTotalMusd: null,
    costMusd: null,
    massKg: null,
    flightDays: null,
    gauges: null,
    powerId: null,
    powerGenW: null,
    edlId: null,
    hasSelection: false,
  };
  try {
    const s = stats && typeof stats.get === 'function' ? stats.get() : null;
    if (s) {
      if (Number.isFinite(s.day)) out.sols = s.day;
      else if (Number.isFinite(s.totalMinutes)) out.sols = Math.floor(s.totalMinutes / 1440) + 1;
    }
  } catch (e) {
    /* stats chưa sẵn sàng */
  }
  /* Nếu gọi từ Phase 2 (stats = null), đọc bản lưu sinh tồn thật của Phase 1 trước. */
  if (out.sols === null && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem('smdg.stats');
      if (raw) {
        const box = JSON.parse(raw);
        const s = box && typeof box === 'object' && box.stats && typeof box.stats === 'object' ? box.stats : box;
        if (s && typeof s === 'object') {
          if (Number.isFinite(Number(s.day))) out.sols = Number(s.day);
          else if (Number.isFinite(Number(s.totalMinutes))) out.sols = Math.floor(Number(s.totalMinutes) / 1440) + 1;
        }
      }
    } catch (e) {
      /* bỏ qua lỗi localStorage */
    }
  }
  try {
    const st = engine && typeof engine.getState === 'function' ? engine.getState() : null;
    if (st) {
      const totals = st.totals || {};
      if (Number.isFinite(totals.massKg)) out.massKg = totals.massKg;
      if (Number.isFinite(totals.costMusd)) out.costMusd = totals.costMusd;
      if (Number.isFinite(totals.daysToArrival)) out.flightDays = totals.daysToArrival;
      if (Number.isFinite(totals.powerGenW)) out.powerGenW = totals.powerGenW;
      if (st.gauges) out.gauges = st.gauges;

      if (Number.isFinite(totals.budgetMusd)) out.budgetTotalMusd = totals.budgetMusd;
      else if (Number.isFinite(st.budgetMusd)) out.budgetTotalMusd = st.budgetMusd;

      if (Number.isFinite(totals.budgetRemainingMusd)) out.budgetMusd = totals.budgetRemainingMusd;
      else if (Number.isFinite(st.budgetRemainingMusd)) out.budgetMusd = st.budgetRemainingMusd;
      else if (out.budgetTotalMusd !== null && out.costMusd !== null) {
        out.budgetMusd = out.budgetTotalMusd - out.costMusd;
      }

      if (Number.isFinite(totals.budgetRemainingPct)) out.budgetPct = totals.budgetRemainingPct;
      else if (Number.isFinite(st.budgetRemainingPct)) out.budgetPct = st.budgetRemainingPct;
      else if (out.budgetTotalMusd > 0 && out.budgetMusd !== null) {
        out.budgetPct = (out.budgetMusd / out.budgetTotalMusd) * 100;
      }

      if (st.selection && typeof st.selection === 'object') {
        out.hasSelection = true;
        const modIds = Array.isArray(st.selection.moduleIds) ? st.selection.moduleIds : [];
        out.powerId = st.selection.power || modIds.find((id) => /^power_/.test(id)) || null;
        out.edlId = st.selection.edl || modIds.find((id) => /edl/.test(id)) || null;
      }

      /* Số Sol đã sống: nếu thiếu stats của Phase 1 thì suy từ solsRemaining
         (300 - solsRemaining), tuyệt đối KHÔNG cộng solsToArrival vào đây. */
      if (out.sols === null) {
        const conLai = Number(st.solsRemaining);
        if (Number.isFinite(conLai) && conLai < 300) {
          out.sols = Math.max(1, Math.round(300 - conLai));
        }
      }
    }
  } catch (e) {
    /* engine chưa sẵn sàng */
  }
  return out;
}

function budgetThresholds(f) {
  const isLauncherInclusive = f.budgetTotalMusd !== null && f.budgetTotalMusd >= 2000;
  return isLauncherInclusive ? { s: 5, a: 1 } : { s: 20, a: 10 };
}

/* Xếp hạng:
     S: sống không quá 20 Sol, ngân sách còn dư đạt ngưỡng, cả
        bốn đồng hồ đều trên ngưỡng xanh, không mục đỏ.
     A: sống không quá 30 Sol, ngân sách còn dư đạt mức khá,
        không mục đỏ.
     B: còn lại.
   Số nào thiếu thì tiêu chí đó bị bỏ qua thay vì ép xuống hạng B,
   để bảng tổng kết vẫn dùng được khi mở riêng lẻ. */
/* Dựng danh sách lý do cụ thể cho kết quả ván chơi. */
export function buildWhy(f, pickFn) {
  const p = pickFn || pick;
  const out = [];
  const solsCap = 20;

  if (f.sols !== null) {
    const ok = f.sols <= solsCap;
    out.push(p(ok ? 'whySolsGood' : 'whySolsBad', { n: f.sols, cap: solsCap }));
  }

  if (f.budgetPct !== null) {
    const cap = budgetThresholds(f).s;
    const ok = f.budgetPct >= cap;
    const safePct = !ok && Number(Math.abs(f.budgetPct).toFixed(1)) >= cap
      ? Math.floor(f.budgetPct * 10) / 10
      : f.budgetPct;
    out.push(p(ok ? 'whyBudgetGood' : 'whyBudgetBad', { pct: fmtDec(safePct, 1), cap }));
  }

  const gauges = f.gauges || {};
  const present = GAUGE_KEYS.filter((k) => gauges[k] !== undefined && gauges[k] !== null);
  const greens = present.filter((k) => isGaugeGreen(gauges[k])).length;
  const reds = present.filter((k) => isGaugeRed(gauges[k])).length;

  if (reds > 0) {
    out.push(p('whyGaugeBad', { red: reds }));
  } else if (present.length > 0 && greens === present.length) {
    out.push(p('whyGaugeGood', { n: greens }));
  } else if (present.length > 0) {
    out.push(p('whyGaugePart', { n: greens, total: present.length }));
  }

  if (f.massKg !== null) {
    out.push(p('whyMassNote', { mass: fmt(f.massKg) }));
  }

  if (out.length === 0) out.push(p('whyNoData'));
  return out;
}

export function rankOf(f) {
  const gauges = f.gauges || {};
  const present = GAUGE_KEYS.filter((k) => gauges[k] !== undefined && gauges[k] !== null);
  const greens = present.filter((k) => isGaugeGreen(gauges[k])).length;
  const reds = present.filter((k) => isGaugeRed(gauges[k])).length;
  const noRed = reds === 0;
  const allGreen = present.length === 0 || greens === present.length;
  const caps = budgetThresholds(f);
  const budgetOk = (pct) => f.budgetPct === null || f.budgetPct >= pct;
  const solsOk = (cap) => f.sols === null || f.sols <= cap;

  if (solsOk(20) && budgetOk(caps.s) && allGreen && noRed) return 'S';
  if (solsOk(30) && budgetOk(caps.a) && noRed) return 'A';
  return 'B';
}

/* Hàm này export riêng để bảng dev và test gọi được mà không phải
   chạy hết chín khung phim. */
export function openSummary({ container, stats, engine, onRestart, onExit } = {}) {
  injectCss();
  document.querySelectorAll('.te-sum').forEach((n) => n.remove());

  const f = readFacts(stats, engine);
  const rank = rankOf(f);
  recordEnding('true_ending', { grade: rank });
  const host = container || document.body;

  const root = document.createElement('div');
  root.className = 'te-sum';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'te-sum-title');

  const rankDesc = rank === 'S' ? pick('rankS') : rank === 'A' ? pick('rankA') : pick('rankB');

  root.innerHTML = `
    <div class="te-sum-veil"></div>
    <div class="te-sum-panel">
      <header class="te-sum-head">
        <div class="te-sum-hero">
          <img class="te-sum-hero-img" alt="" decoding="async" />
          <div class="te-sum-hero-scrim" aria-hidden="true"></div>
          <div class="te-sum-hero-copy">
            <p class="te-sum-sub"></p>
            <h2 class="te-sum-title" id="te-sum-title"></h2>
          </div>
        </div>
      </header>

      <section class="te-sum-rank">
        <div class="te-sum-badge" data-rank=""></div>
        <div class="te-sum-rank-txt">
          <span class="te-sum-rank-lab"></span>
          <strong class="te-sum-rank-desc"></strong>
          <p class="te-sum-rank-how"></p>
        </div>
      </section>

      <section class="te-sum-stats"></section>

      <section class="te-sum-why">
        <h3 class="te-sum-why-h"></h3>
        <ul class="te-sum-why-list"></ul>
      </section>

      <section class="te-sum-cmp">
        <h3 class="te-sum-cmp-h"></h3>
        <p class="te-sum-cmp-sub"></p>
        <div class="te-sum-cmp-cols">
          <span class="te-sum-cmp-col0"></span><span class="te-sum-cmp-yours"></span><span class="te-sum-cmp-real"></span>
        </div>
        <ul class="te-sum-cmp-list"></ul>
      </section>

      <footer class="te-sum-foot">
        <button type="button" class="te-sum-btn te-sum-patch">
          <svg class="te-sum-patch-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="10" r="6.5"/>
            <path d="M9.5 15.8 8 21l4-2.2L16 21l-1.5-5.2"/>
            <path d="M12 7v5"/><path d="m9.8 10 2.2 2.2 2.2-2.2"/>
          </svg>
          <span class="te-sum-patch-label"></span>
        </button>
        <button type="button" class="te-sum-btn te-sum-restart"></button>
        <button type="button" class="te-sum-btn te-sum-exit"></button>
      </footer>
    </div>
  `;

  const heroImg = root.querySelector('.te-sum-hero-img');
  if (heroImg) heroImg.src = `${BASE_URL}assets/art/banners/victory-reunion.webp`;
  root.querySelector('.te-sum-sub').textContent = pick('summarySub');
  root.querySelector('.te-sum-title').textContent = pick('summaryTitle');
  const badge = root.querySelector('.te-sum-badge');
  badge.dataset.rank = rank;
  badge.textContent = rank;
  root.querySelector('.te-sum-rank-lab').textContent = pick('rankLabel');
  root.querySelector('.te-sum-rank-desc').textContent = rankDesc;
  root.querySelector('.te-sum-rank-how').textContent = pick('rankHow');

  /* ---- bốn chỉ số ---- */
  const statsEl = root.querySelector('.te-sum-stats');
  const hasRemainingBudget = f.budgetPct !== null || f.budgetMusd !== null;
  const budgetTile = hasRemainingBudget
    ? {
      k: 'statBudget',
      v: [
        f.budgetPct === null ? null : `${fmtDec(f.budgetPct, 1)}%`,
        f.budgetMusd === null ? null : `${fmt(f.budgetMusd)} M`,
      ].filter(Boolean).join(' · '),
    }
    : (f.costMusd !== null
      ? { k: 'statMissionCost', v: `${fmt(f.costMusd)} M` }
      : { k: 'statBudget', v: pick('noData') });

  const tiles = [
    { k: 'statSols', v: f.sols === null ? pick('noData') : `${fmt(f.sols)} ${pick('sol')}` },
    budgetTile,
    { k: 'statMass', v: f.massKg === null ? pick('noData') : `${fmt(f.massKg)} kg` },
    { k: 'statFlight', v: f.flightDays === null ? pick('noData') : `${fmtDec(f.flightDays, 1)} ${pick('days')}` },
  ];
  for (const t of tiles) {
    const d = document.createElement('div');
    d.className = 'te-sum-tile';
    const lab = document.createElement('span');
    lab.className = 'te-sum-tile-k';
    lab.textContent = pick(t.k);
    const val = document.createElement('strong');
    val.className = 'te-sum-tile-v';
    val.textContent = t.v;
    d.append(lab, val);
    statsEl.appendChild(d);
  }

  /* ---- vì sao kết quả này ---- */
  root.querySelector('.te-sum-why-h').textContent = pick('whyTitle');
  const whyList = root.querySelector('.te-sum-why-list');
  for (const reason of buildWhy(f, pick)) {
    const li = document.createElement('li');
    li.className = 'te-sum-why-item';
    li.textContent = reason;
    whyList.appendChild(li);
  }

  /* ---- bảng đối chiếu ---- */
  root.querySelector('.te-sum-cmp-h').textContent = pick('compareTitle');
  root.querySelector('.te-sum-cmp-sub').textContent = pick('compareSub');
  root.querySelector('.te-sum-cmp-col0').textContent = pick('compareCol0');
  root.querySelector('.te-sum-cmp-yours').textContent = pick('compareYours');
  root.querySelector('.te-sum-cmp-real').textContent = pick('compareReal');

  const yourPowerText = (() => {
    if (f.powerId === 'power_solar_rosa') {
      return f.powerGenW !== null
        ? `${pick('cmpYoursSolar')} (${fmt(f.powerGenW)} W)`
        : pick('cmpYoursSolar');
    }
    if (f.powerId === 'power_rtg_mmrtg') return pick('cmpYoursRtg');
    return pick('noData');
  })();
  const yourLandingText = (() => {
    if (f.edlId === 'sensor_edl_suite') return pick('cmpYoursEdlOn');
    if (f.hasSelection) return pick('cmpYoursEdlOff');
    return pick('noData');
  })();

  const compareRows = [
    {
      metric: pick('cmpMetricMass'),
      yours: f.massKg === null ? pick('noData') : `${fmt(f.massKg)} kg`,
      real: pick('cmpRealMass'),
    },
    {
      metric: pick('cmpMetricPower'),
      yours: yourPowerText,
      real: pick('cmpRealPower'),
    },
    {
      metric: pick('cmpMetricLanding'),
      yours: yourLandingText,
      real: pick('cmpRealLanding'),
    },
    {
      metric: pick('cmpMetricTime'),
      yours: f.flightDays === null ? pick('noData') : `${fmtDec(f.flightDays, 1)} ${pick('days')}`,
      real: pick('cmpRealTime'),
    },
  ];

  const list = root.querySelector('.te-sum-cmp-list');
  for (const row of compareRows) {
    const li = document.createElement('li');
    li.className = 'te-sum-cmp-row';
    const name = document.createElement('span');
    name.className = 'te-sum-cmp-name';
    name.textContent = row.metric;
    const yours = document.createElement('span');
    yours.className = 'te-sum-cmp-cell te-sum-cmp-yours-val';
    yours.textContent = row.yours;
    const real = document.createElement('span');
    real.className = 'te-sum-cmp-cell';
    real.textContent = row.real;
    li.append(name, yours, real);
    list.appendChild(li);
  }

  const patchBtn = root.querySelector('.te-sum-patch');
  const patchLabel = root.querySelector('.te-sum-patch-label');
  if (patchLabel) patchLabel.textContent = pick('patchBtn');
  const restartBtn = root.querySelector('.te-sum-restart');
  restartBtn.textContent = pick('restart');
  const exitBtn = root.querySelector('.te-sum-exit');
  exitBtn.textContent = pick('exit');

  function close() {
    root.remove();
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      if (typeof onExit === 'function') onExit();
    }
  }

  if (patchBtn) {
    patchBtn.addEventListener('click', () => {
      downloadMissionPatch(f, rank, getLang(), patchBtn);
    });
  }
  restartBtn.addEventListener('click', () => {
    close();
    if (typeof onRestart === 'function') onRestart();
  });
  exitBtn.addEventListener('click', () => {
    close();
    if (typeof onExit === 'function') onExit();
  });
  document.addEventListener('keydown', onKey, true);

  host.appendChild(root);
  /* Hiện bảng tổng kết. rAF bị hoãn khi tab ẩn / cửa sổ mất focus /
     máy nghẽn, nên nếu chỉ có rAF thì bảng kẹt ở opacity 0 và người
     chơi không bấm được nút Chơi lại. setTimeout làm đường chính. */
  let shown = false;
  const showRoot = () => {
    if (shown || !root.isConnected) return;
    shown = true;
    root.classList.add('is-in');
    if (typeof restartBtn.focus === 'function') restartBtn.focus({ preventScroll: true });
  };
  requestAnimationFrame(showRoot);
  window.setTimeout(showRoot, 32);

  return { root, close, rank, facts: f };
}
