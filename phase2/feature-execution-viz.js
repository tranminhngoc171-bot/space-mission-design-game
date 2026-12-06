/* ============================================================
   feature-execution-viz.js
   Bước bay và hạ cánh của trung tâm điều khiển.

   Ba phần nối tiếp nhau:
     1. BAY. Bản đồ quỹ đạo Hohmann 258,9 ngày. Dùng lại
        createMissionViz của mission-viz.js. Chỉ khi không nạp
        được module đó mới tự vẽ Canvas dự phòng theo cùng phong
        cách. Kèm dải số liệu thời gian thực: ngày, AU, km, trễ
        tín hiệu một chiều.
     2. TRUYỀN LỆNH. Đi được 75 phần trăm quãng bay thì dừng, chạy
        hiệu ứng sóng lệnh từ Trái Đất sang Sao Hỏa, xin người trên
        mặt đất cắm đèn hiệu dẫn đường.
     3. HẠ CÁNH EDL. Bảy phút kinh hoàng, ba mốc: bung dù, bật động
        cơ hãm, tiếp đất cáp tời. Sau đó là bảng tổng kết sứ mệnh.

   Quy tắc dự án:
     - đường dẫn lấy bằng new URL('.', import.meta.url).href
     - không dấu gạch dài trong chuỗi hiển thị
     - song ngữ Việt và Anh, chuỗi giữ trong chính file này
     - màu lấy từ ../css/tokens.css
     - vùng bấm tối thiểu 44px, tôn trọng chế độ giảm chuyển động
   ============================================================ */

import { getLang, onLangChange } from '../i18n.js';
import { playUiConfirm, playUiToggle } from '../ui-sfx.js';
import { mountEdlScene } from './feature-edl-scene.js';
import {
  ensureCrewCouncilCss,
  loadCrewEvents,
  createCrewSession,
  pickCrewEvent,
  openCrewCouncil,
  mountCrewCohesionBar,
  isMutinyState,
} from './feature-crew-council.js';

const BASE = new URL('.', import.meta.url).href;

/* ---------- hằng số ---------- */

const TRANSFER_DAYS = 258.9;
const EARTH_MARS_PEAK_KM = 401000000;
const LIGHT_KM_S = 299792.458;
const COMMAND_AT = 0.75;          /* phần trăm quãng bay thì gửi lệnh */
const STAGE_MS = 2300;            /* mỗi mốc EDL khoảng 2,3 giây */
const QTE_OPEN_AT = 0.06;
const QTE_CLOSE_AT = 0.80;
const COUNCIL_MILESTONES = [
  { progress: 0.18, phase: 'cruise' },
  { progress: 0.40, phase: 'cruise' },
  { progress: 0.62, phase: 'approach' },
];

const CHATTER_MSGS = {
  vi: [
    { tag: '[DSN +4,2p trễ]', msg: 'Houston Flight: Xung quỹ đạo ổn định, dàn pin nạp 98%.' },
    { tag: '[DSN +7,6p trễ]', msg: 'Đài Goldstone 70m: Khóa pha băng tần X thành công, đường truyền thông suốt.' },
    { tag: '[DSN +11,4p trễ]', msg: 'Trạm Ares III: Chúng tôi vẫn giữ được nhà kính, đang chờ các bạn.' },
    { tag: '[DSN +14,1p trễ]', msg: 'Y sinh Houston: Nhịp sinh học phi hành đoàn tốt, bức xạ dưới ngưỡng an toàn.' },
    { tag: '[DSN +16,8p trễ]', msg: 'Tàu quỹ đạo MRO: Bầu trời vùng bãi đáp quang đãng, gió tầng thấp dưới 9 m/s.' },
    { tag: '[DSN +19,3p trễ]', msg: 'Chỉ huy mặt đất Sao Hỏa: Pin đèn hiệu bãi đáp đã sạc đầy, sẵn sàng bắt sóng.' },
  ],
  en: [
    { tag: '[DSN +4.2m delay]', msg: 'Houston Flight: Trajectory burn nominal, solar arrays charging at 98%.' },
    { tag: '[DSN +7.6m delay]', msg: 'Goldstone 70m Dish: X-band carrier phase locked, optical nav link nominal.' },
    { tag: '[DSN +11.4m delay]', msg: 'Ares III Outpost: We kept the greenhouse alive, standing by for your arrival.' },
    { tag: '[DSN +14.1m delay]', msg: 'Houston Flight Surgeon: Crew vitals steady, radiation dose well below limits.' },
    { tag: '[DSN +16.8m delay]', msg: 'MRO Relay Orbiter: Landing ellipse skies clear, surface wind shear under 9 m/s.' },
    { tag: '[DSN +19.3m delay]', msg: 'Mars Surface Lead: Landing beacon cells fully charged, ready for uplink.' },
  ],
};

/* ---------- chuỗi song ngữ ---------- */

const T = {
  vi: {
    title: 'Bay và hạ cánh',
    titleEn: 'Cruise and landing',
    tag: 'Bước 4',
    tagEn: 'Step 4',
    phaseCruise: 'Bay',
    phaseCruiseEn: 'Cruise',
    phaseCommand: 'Truyền lệnh',
    phaseCommandEn: 'Command uplink',
    phaseEdl: 'Hạ cánh',
    phaseEdlEn: 'EDL',
    phaseSummary: 'Tổng kết',
    phaseSummaryEn: 'Summary',

    dayLabel: 'Ngày bay',
    dayEn: 'Flight day',
    ofDays: 'trên 258,9 ngày',
    distanceLabel: 'Khoảng cách',
    delayLabel: 'Trễ tín hiệu một chiều',
    delayEn: 'One way light time',
    minutes: 'phút',
    etaLabel: 'Còn tới Sao Hỏa',

    speedUp: 'Tua nhanh hơn',
    play: 'Chạy tiếp',
    pause: 'Tạm dừng',
    speedCtrlLabel: 'Tốc độ bay',

    cmdTitle: 'Sắp tới Sao Hỏa',
    earthName: 'TRÁI ĐẤT',
    marsName: 'SAO HỎA',
    colReference: 'THAM CHIẾU',
    colDesign: 'THIẾT KẾ',
    cmdBody: 'Trái Đất gửi lệnh yêu cầu người trên mặt đất cắm đèn hiệu dẫn đường.',
    cmdBodyEn: 'Earth is sending a command asking the crew on the ground to set up the landing beacon.',
    cmdNote: 'Sóng lệnh đi từ Trái Đất sang Sao Hỏa, mất khoảng {min} phút mỗi chiều. Không ai bấm nút được hai lần nếu sai.',
    cmdSending: 'Đang gửi',
    cmdButton: 'Kích hoạt đèn hiệu bãi đáp',
    cmdButtonEn: 'Activate landing beacon',
    cmdAck: 'Đèn hiệu bãi đáp đã bật. Tàu bắt đầu vào khí quyển.',
    landNoBeaconWarn: 'Hạ cánh ngay là mạo hiểm: chưa có đèn hiệu, tàu sẽ đáp mù và rất dễ hỏng.',
    landNow: 'Hạ cánh ngay',
    landRiskSub: 'Cảnh báo đáp mù: chưa có đèn hiệu bãi đáp, tàu sẽ hạ cánh mù và rất dễ gặp nạn.',
    landConfirmMsg: 'Xác nhận hạ cánh mù không đèn hiệu? Không có mốc dẫn đường, tàu gần như chắc chắn hỏng khi chạm đất.',
    landConfirmBtn: 'Xác nhận đáp mù',
    landCancel: 'Quay lại bật đèn hiệu',

    edlTitle: 'Bảy phút kinh hoàng',
    edlTitleEn: 'Seven minutes of terror',
    edlSub: 'Tàu lao vào khí quyển Sao Hỏa. Mọi thứ phải tự chạy, không ai can thiệp kịp từ Trái Đất.',
    edlNasa: 'EDL, Entry Descent Landing',
    stage1: 'Bung dù giảm tốc',
    stage1En: 'Parachute deploy',
    stage1Note: 'Dù hình bán cầu mở ra, cản không khí hãm tàu lại.',
    stage2: 'Kích hoạt động cơ hãm',
    stage2En: 'Retro engine burn',
    stage2Note: 'Lửa phụt xuống, động cơ đẩy ngược để tàu chậm dần.',
    stage3: 'Tiếp đất cáp tời',
    stage3En: 'Skycrane touchdown',
    stage3Note: 'Cáp tời hạ nhẹ khoang đáp, bụi cuộn lên khi chạm đất.',
    qteStage1: '[SPACE] BUNG DÙ SIÊU ÂM',
    qteStage2: '[SPACE] ĐỐT ĐỘNG CƠ HÃM',
    qteStage3: '[SPACE] CẮT CÁP TIẾP ĐẤT',
    qtePerfect: 'CHUẨN XÁC! SAI SỐ < 120 m',
    qteAuto: 'TỰ ĐỘNG KÍCH HOẠT',
    stageSynced: 'Chuẩn xác',
    speedLabel: 'Tốc độ',
    kmh: 'km/h',
    altLabel: 'Độ cao',
    meter: 'm',
    waiting: 'Đang chờ',
    running: 'Đang chạy',
    done: 'Xong',

    sumTitle: 'Bảng tổng kết sứ mệnh',
    sumTitleEn: 'Mission summary',
    sumNasa: 'Kiến trúc tham chiếu',
    sumPlayer: 'Thiết kế của bạn',
    sumMass: 'Khối lượng',
    sumMassEn: 'Mass',
    sumCost: 'Chi phí',
    sumCostEn: 'Cost',
    sumDays: 'Thời gian bay',
    sumDaysEn: 'Flight time',
    sumVerdict: 'Kết luận',
    sumVerdictEn: 'Verdict',
    sumUnitKg: 'kg',
    sumUnitMusd: 'triệu USD',
    sumUnitDays: 'ngày',
    sumNoData: 'Chưa có số liệu so sánh từ engine.',
    sumDisclaimer:
      'Kiến trúc tham chiếu do nhóm làm game dựng lại từ dữ liệu NASA, không phải một con tàu NASA có thật đang bay. Con số dùng để so sánh, không phải bản thiết kế chính thức.',
    sumReference: 'Tham chiếu',
    sumBetter: 'nhẹ hơn',
    sumWorse: 'nặng hơn',
    sumCheaper: 'rẻ hơn',
    sumCostlier: 'đắt hơn',
    sumLonger: 'lâu hơn',
    sumShorter: 'nhanh hơn',
    sumSame: 'bằng nhau',
    replay: 'Chơi lại',
    replayEn: 'Play again',
    finish: 'Xong',
    finishEn: 'Done',
    landed: 'Đã hạ cánh',
  },
  en: {
    title: 'Cruise and landing',
    titleEn: 'Bay và hạ cánh',
    tag: 'Step 4',
    tagEn: 'Bước 4',
    phaseCruise: 'Cruise',
    phaseCruiseEn: 'Bay',
    phaseCommand: 'Command uplink',
    phaseCommandEn: 'Truyền lệnh',
    phaseEdl: 'EDL',
    phaseEdlEn: 'Hạ cánh',
    phaseSummary: 'Summary',
    phaseSummaryEn: 'Theo dõi',
    dayLabel: 'Flight day',
    dayEn: 'Ngày bay',
    ofDays: 'of 258.9 days',
    distanceLabel: 'Distance',
    delayLabel: 'One way light time',
    delayEn: 'Trễ tín hiệu',
    minutes: 'min',
    etaLabel: 'To Mars',
    speedUp: 'Faster',
    play: 'Continue',
    pause: 'Pause',
    speedCtrlLabel: 'Cruise speed',
    cmdTitle: 'Approaching Mars',
    earthName: 'EARTH',
    marsName: 'MARS',
    colReference: 'REFERENCE',
    colDesign: 'YOUR DESIGN',
    cmdBody: 'Earth is sending a command asking the crew on the ground to set up the landing beacon.',
    cmdBodyEn: 'Trái Đất gửi lệnh yêu cầu người trên mặt đất cắm đèn hiệu dẫn đường.',
    cmdNote: 'The command takes about {min} minutes each way. Nobody gets to press the button twice.',
    cmdSending: 'Sending',
    cmdButton: 'Activate landing beacon',
    cmdButtonEn: 'Kích hoạt đèn hiệu bãi đáp',
    cmdAck: 'Beacon is on. The craft is entering the atmosphere.',
    landNoBeaconWarn: 'Landing now is a gamble: with no beacon the ship lands blind and is very likely to crash.',
    landNow: 'Land now',
    landRiskSub: 'Blind-landing risk: without the landing beacon, the craft lands blind and crash risk is extreme.',
    landConfirmMsg: 'Confirm blind landing without beacon? Without a ground guide, the craft is very likely to crash on touchdown.',
    landConfirmBtn: 'Confirm blind landing',
    landCancel: 'Back, activate beacon',
    edlTitle: 'Seven minutes of terror',
    edlTitleEn: 'Bảy phút kinh hoàng',
    edlSub: 'The craft hits the Martian atmosphere. Everything must run on its own, nobody on Earth can help in time.',
    edlNasa: 'EDL, Entry Descent Landing',
    stage1: 'Parachute deploy',
    stage1En: 'Bung dù giảm tốc',
    stage1Note: 'A hemispherical canopy opens and air drag slows the craft.',
    stage2: 'Retro engine burn',
    stage2En: 'Kích hoạt động cơ hãm',
    stage2Note: 'Engines fire downward and push the craft to a stop.',
    stage3: 'Skycrane touchdown',
    stage3En: 'Tiếp đất cáp tời',
    stage3Note: 'Bridle lowers the lander gently as dust rolls across the surface.',
    qteStage1: '[SPACE] DEPLOY SUPERSONIC CHUTE',
    qteStage2: '[SPACE] FIRE RETRO THRUSTERS',
    qteStage3: '[SPACE] CUT SKYCRANE BRIDLE',
    qtePerfect: 'BULLSEYE! DRIFT < 120 m',
    qteAuto: 'AUTO-TRIGGERED',
    stageSynced: 'Synced',
    speedLabel: 'Speed',
    kmh: 'km/h',
    altLabel: 'Altitude',
    meter: 'm',
    waiting: 'Waiting',
    running: 'Running',
    done: 'Done',
    sumTitle: 'Mission summary',
    sumTitleEn: 'Bảng tổng kết sứ mệnh',
    sumNasa: 'Reference architecture',
    sumPlayer: 'Your design',
    sumMass: 'Mass',
    sumMassEn: 'Khối lượng',
    sumCost: 'Cost',
    sumCostEn: 'Chi phí',
    sumDays: 'Flight time',
    sumDaysEn: 'Thời gian bay',
    sumVerdict: 'Verdict',
    sumVerdictEn: 'Kết luận',
    sumUnitKg: 'kg',
    sumUnitMusd: 'million USD',
    sumUnitDays: 'days',
    sumNoData: 'The engine has not returned comparison data yet.',
    sumDisclaimer:
      'The reference architecture is rebuilt by the game team from NASA data, it is not a real NASA spacecraft now flying. It exists for comparison, not as an official design.',
    sumReference: 'Reference',
    sumBetter: 'lighter',
    sumWorse: 'heavier',
    sumCheaper: 'cheaper',
    sumCostlier: 'costlier',
    sumLonger: 'longer',
    sumShorter: 'faster',
    sumSame: 'same',
    replay: 'Play again',
    replayEn: 'Chơi lại',
    finish: 'Done',
    finishEn: 'Xong',
    landed: 'Landed',
  },
};

/* ---------- tiện ích ---------- */

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* Dự án cấm dấu gạch dài. Chuỗi từ engine cũng phải đi qua đây. */
function clean(str) {
  return String(str == null ? '' : str).replace(/\s*[\u2013\u2014]\s*/g, ' - ');
}

function fill(str, vars) {
  let s = str;
  for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
}

/* Số kiểu Việt Nam: dấu chấm ngăn nghìn, dấu phẩy ngăn thập phân. */
function fmtNum(value, digits = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  const fixed = n.toFixed(digits);
  const parts = fixed.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return digits > 0 ? parts.join(',') : parts[0];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

let cssInjected = false;

function injectCss() {
  if (cssInjected) return;
  cssInjected = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = BASE + 'css-execution.css';
  link.dataset.featureCss = 'execution';
  document.head.appendChild(link);
}

function readMotion() {
  let gameOn = true;
  try {
    if (document.documentElement.classList.contains('motion-off')) gameOn = false;
  } catch {
    /* không có document thì bỏ qua */
  }
  let osOk = true;
  try {
    osOk = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    osOk = true;
  }
  return gameOn && osOk;
}

/* Trễ tín hiệu MỘT chiều, tính bằng phút, từ khoảng cách km. */
function delayMinutesFromKm(km) {
  const d = Number(km);
  if (!Number.isFinite(d) || d < 0) return 0;
  return d / LIGHT_KM_S / 60;
}

/* ---------- module chính ---------- */

export function mountExecution({ container, engine, onDone, startCohesion } = {}) {
  if (!container) throw new Error('mountExecution cần container');
  injectCss();
  ensureCrewCouncilCss();

  /* Chọn bảng theo ngôn ngữ đang bật (xem chú thích trong
     feature-cml4-checklist.js: bản cũ luôn đọc T.vi). */
  const lang = () => (getLang() === 'en' ? T.en : T.vi);
  const t = (key) => (lang()[key] != null ? lang()[key] : key);

  const root = document.createElement('section');
  root.className = 'exv';
  root.setAttribute('aria-label', t('title'));
  root.innerHTML = `
    <header class="exv-head">
      <div class="exv-head-text">
        <p class="exv-tag">
          <span class="exv-tag-step">${esc(t('tag'))}</span>
        </p>
        <h2 class="exv-title">
          <span class="exv-title-vi">${esc(t('title'))}</span>
        </h2>
      </div>
      <ol class="exv-chips" aria-label="${esc(t('title'))}">
        <li class="exv-chip is-active" data-chip="cruise"><i aria-hidden="true">1</i><span>${esc(t('phaseCruise'))}</span></li>
        <li class="exv-chip" data-chip="command"><i aria-hidden="true">2</i><span>${esc(t('phaseCommand'))}</span></li>
        <li class="exv-chip" data-chip="edl"><i aria-hidden="true">3</i><span>${esc(t('phaseEdl'))}</span></li>
        <li class="exv-chip" data-chip="summary"><i aria-hidden="true">4</i><span>${esc(t('phaseSummary'))}</span></li>
      </ol>
    </header>

    <div class="exv-scene-host"></div>

    <!-- PHẦN 1: BAY -->
    <section class="exv-phase exv-phase-cruise" data-phase="cruise">
      <div class="exv-strip">
        <div class="exv-strip-block">
          <span class="exv-strip-k" data-lbl="dayLabel">${esc(t('dayLabel'))}</span>
          <span class="exv-strip-v"><b data-out="day">0,0</b><i data-lbl="ofDays">${esc(t('ofDays'))}</i></span>
        </div>
        <div class="exv-strip-block">
          <span class="exv-strip-k" data-lbl="distanceLabel">${esc(t('distanceLabel'))}</span>
          <span class="exv-strip-v"><b data-out="au">0,000</b><i>AU</i><span class="exv-strip-km"><u data-out="km">0</u><i>km</i></span></span>
        </div>
        <div class="exv-strip-block is-delay">
          <span class="exv-strip-k" data-lbl="delayLabel">${esc(t('delayLabel'))}</span>
          <span class="exv-strip-v"><b data-out="delay">0,0</b><i data-lbl="minutes">${esc(t('minutes'))}</i></span>
        </div>
        <div class="exv-strip-block is-prog">
          <div class="exv-bar">
            <span class="exv-bar-fill" data-out="fill"></span>
            <span class="exv-bar-milestone" data-milestone="0" style="left:18%" aria-hidden="true"></span>
            <span class="exv-bar-milestone" data-milestone="1" style="left:40%" aria-hidden="true"></span>
            <span class="exv-bar-milestone" data-milestone="2" style="left:62%" aria-hidden="true"></span>
            <span class="exv-bar-mark" data-out="mark" aria-hidden="true"></span>
          </div>
          <span class="exv-strip-k is-small" data-out="etaLine"><span data-out="pct">0</span>% · ${esc(t('etaLabel'))} <b data-out="eta">258,9</b> ${esc(t('ofDays'))}</span>
        </div>
      </div>
      <div class="exv-cruise-bar">
        <div class="exv-crew-host"></div>
        <div class="exv-speed-ctrl" role="group" aria-label="${esc(t('speedCtrlLabel'))}">
          <span class="exv-speed-label" data-out="speedCtrlLabel">${esc(t('speedCtrlLabel'))}</span>
          <button type="button" class="exv-speed-btn" data-speed="1" aria-pressed="false">1x</button>
          <button type="button" class="exv-speed-btn is-active" data-speed="5" aria-pressed="true" title="${esc(t('speedUp'))}">5x</button>
          <button type="button" class="exv-speed-btn is-play" data-act="toggle-play" aria-pressed="false">${esc(t('pause'))}</button>
        </div>
      </div>
      <div class="exv-chatter" data-out="chatterBar" role="status" aria-live="off">
        <span class="exv-chatter-dot" aria-hidden="true"></span>
        <span class="exv-chatter-tag" data-out="chatterTag"></span>
        <span class="exv-chatter-msg" data-out="chatterMsg"></span>
      </div>
      <div class="exv-viz-host"></div>
      <p class="exv-fallback-note" hidden></p>
    </section>

    <!-- PHẦN 2: TRUYỀN LỆNH -->
    <section class="exv-phase exv-phase-command" data-phase="command" hidden>
      <div class="exv-cmd">
        <div class="exv-cmd-visual">
          <svg class="exv-wave" viewBox="0 0 640 260" role="img" aria-label="${esc(t('cmdTitle'))}">
            <defs>
              <linearGradient id="exv-wave-grad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="var(--cyan)" stop-opacity=".18"></stop>
                <stop offset="55%" stop-color="var(--cyan)" stop-opacity=".9"></stop>
                <stop offset="100%" stop-color="var(--amber)" stop-opacity=".85"></stop>
              </linearGradient>
              <radialGradient id="exv-earth-grad" cx="38%" cy="34%" r="70%">
                <stop offset="0%" stop-color="#4fb8c9"></stop>
                <stop offset="62%" stop-color="#20505a"></stop>
                <stop offset="100%" stop-color="#0a1418"></stop>
              </radialGradient>
              <radialGradient id="exv-mars-grad" cx="38%" cy="34%" r="70%">
                <stop offset="0%" stop-color="#d9694f"></stop>
                <stop offset="62%" stop-color="#5c2a20"></stop>
                <stop offset="100%" stop-color="#170b08"></stop>
              </radialGradient>
            </defs>
            <path class="exv-wave-path" d="M 96 176 C 236 40, 404 40, 548 176" fill="none"></path>
            <g class="exv-wave-dots"></g>
            <circle class="exv-planet" cx="72" cy="188" r="34" fill="url(#exv-earth-grad)"></circle>
            <circle class="exv-planet-ring" cx="72" cy="188" r="41" fill="none"></circle>
            <circle class="exv-planet" cx="568" cy="188" r="26" fill="url(#exv-mars-grad)"></circle>
            <circle class="exv-planet-ring" cx="568" cy="188" r="33" fill="none"></circle>
            <text class="exv-planet-name" x="72" y="246" text-anchor="middle">${esc(t('earthName'))}</text>
            <text class="exv-planet-name" x="568" y="246" text-anchor="middle">${esc(t('marsName'))}</text>
          </svg>
        </div>
        <div class="exv-cmd-text">
          <h3 class="exv-cmd-title">
            <span data-lbl="cmdTitle">${esc(t('cmdTitle'))}</span>
          </h3>
          <p class="exv-cmd-body" data-lbl="cmdBody">${esc(t('cmdBody'))}</p>
          <p class="exv-cmd-note" data-out="cmdNote"></p>
          <div class="exv-cmd-progress" aria-hidden="true"><span data-out="cmdFill"></span></div>
          <button type="button" class="exv-btn is-primary" data-act="beacon">
            <span>${esc(t('cmdButton'))}</span>
          </button>
          <div class="exv-land-wrap">
            <button type="button" class="exv-btn exv-btn-ghost" data-act="land-now" aria-expanded="false">
              <span>${esc(t('landNow'))}</span>
            </button>
            <p class="exv-cmd-risk" data-out="landRisk">${esc(t('landRiskSub'))}</p>
            <div class="exv-land-confirm" data-out="landConfirm" hidden role="alertdialog" aria-labelledby="exv-land-confirm-msg">
              <p class="exv-land-confirm-msg" id="exv-land-confirm-msg">${esc(t('landConfirmMsg'))}</p>
              <div class="exv-land-confirm-actions">
                <button type="button" class="exv-btn" data-act="land-cancel">${esc(t('landCancel'))}</button>
                <button type="button" class="exv-btn exv-btn-danger" data-act="land-confirm">${esc(t('landConfirmBtn'))}</button>
              </div>
            </div>
          </div>
          <p class="exv-cmd-ack" data-out="ack" hidden></p>
        </div>
      </div>
    </section>

    <!-- PHẦN 3: HẠ CÁNH -->
    <section class="exv-phase exv-phase-edl" data-phase="edl" hidden>
      <div class="exv-edl-head">
        <h3 class="exv-edl-title">
          <span>${esc(t('edlTitle'))}</span>
          <u>${esc(t('edlNasa'))}</u>
        </h3>
        <p class="exv-edl-sub">${esc(t('edlSub'))}</p>
      </div>

      <div class="exv-edl-body">
        <div class="exv-edl-stage-wrap">
          <canvas class="exv-edl-canvas" aria-hidden="true"></canvas>
          <div class="exv-edl-hud">
            <div class="exv-hud-speed">
              <span class="exv-hud-k">${esc(t('speedLabel'))}</span>
              <b data-out="speed">1500</b>
              <i>${esc(t('kmh'))}</i>
            </div>
            <div class="exv-hud-alt">
              <span class="exv-hud-k">${esc(t('altLabel'))}</span>
              <b data-out="alt">12 000</b>
              <i>${esc(t('meter'))}</i>
            </div>
          </div>
        </div>

        <ol class="exv-stages" role="list">
          <li class="exv-stage" data-stage="1">
            <span class="exv-stage-no" aria-hidden="true">1</span>
            <div class="exv-stage-text">
              <b>${esc(t('stage1'))}</b>
              <p>${esc(t('stage1Note'))}</p>
            </div>
            <span class="exv-stage-speed" data-out="s1">1500 → 400</span>
            <span class="exv-stage-state" data-out="state1">${esc(t('waiting'))}</span>
          </li>
          <li class="exv-stage" data-stage="2">
            <span class="exv-stage-no" aria-hidden="true">2</span>
            <div class="exv-stage-text">
              <b>${esc(t('stage2'))}</b>
              <p>${esc(t('stage2Note'))}</p>
            </div>
            <span class="exv-stage-speed" data-out="s2">400 → 20</span>
            <span class="exv-stage-state" data-out="state2">${esc(t('waiting'))}</span>
          </li>
          <li class="exv-stage" data-stage="3">
            <span class="exv-stage-no" aria-hidden="true">3</span>
            <div class="exv-stage-text">
              <b>${esc(t('stage3'))}</b>
              <p>${esc(t('stage3Note'))}</p>
            </div>
            <span class="exv-stage-speed" data-out="s3">20 → 0</span>
            <span class="exv-stage-state" data-out="state3">${esc(t('waiting'))}</span>
          </li>
        </ol>
      </div>
    </section>

    <!-- TỔNG KẾT -->
    <section class="exv-phase exv-summary" data-phase="summary" hidden>
      <div class="exv-sum-head">
        <span class="exv-sum-badge">${esc(t('landed'))}</span>
        <h3 class="exv-sum-title">
          <span>${esc(t('sumTitle'))}</span>
        </h3>
      </div>
      <table class="exv-table">
        <thead>
          <tr>
            <th scope="col"><span>${esc(t('sumReference'))}</span></th>
            <th scope="col"><span>${esc(t('sumNasa'))}</span></th>
            <th scope="col"><span>${esc(t('sumPlayer'))}</span></th>
          </tr>
        </thead>
        <tbody data-out="rows"></tbody>
      </table>
      <p class="exv-sum-verdict" data-out="verdict"></p>
      <p class="exv-sum-note">${esc(t('sumDisclaimer'))}</p>
      <div class="exv-sum-actions">
        <button type="button" class="exv-btn" data-act="replay">
          <span>${esc(t('replay'))}</span>
        </button>
        <button type="button" class="exv-btn is-primary" data-act="finish">
          <span>${esc(t('finish'))}</span>
        </button>
      </div>
    </section>
  `;
  container.appendChild(root);

  /* ---------- tham chiếu DOM ---------- */

  const phaseEls = {
    cruise: root.querySelector('[data-phase="cruise"]'),
    command: root.querySelector('[data-phase="command"]'),
    edl: root.querySelector('[data-phase="edl"]'),
    summary: root.querySelector('[data-phase="summary"]'),
  };
  const vizHost = root.querySelector('.exv-viz-host');
  const crewHost = root.querySelector('.exv-crew-host');
  const speedCtrl = root.querySelector('.exv-speed-ctrl');
  const sceneHost = root.querySelector('.exv-scene-host');
  const edlScene = sceneHost ? mountEdlScene(sceneHost) : null;
  let qteWrap = null;
  let qteBtn = null;
  let qteLabelEl = null;
  let qteCursorEl = null;
  let qteBadgeEl = null;
  if (edlScene && sceneHost) {
    root.classList.add('has-edl-scene');
    qteWrap = document.createElement('div');
    qteWrap.className = 'exv-edl-qte';
    qteWrap.hidden = true;
    qteWrap.innerHTML = `
      <button type="button" class="exv-qte-btn" data-act="edl-qte">
        <span class="exv-qte-label" data-out="qteLabel"></span>
        <span class="exv-qte-track" aria-hidden="true">
          <span class="exv-qte-zone"></span>
          <span class="exv-qte-cursor" data-out="qteCursor"></span>
        </span>
      </button>
      <div class="exv-qte-badge" data-out="qteBadge" hidden role="status" aria-live="polite"></div>
    `;
    sceneHost.appendChild(qteWrap);
    qteBtn = qteWrap.querySelector('[data-act="edl-qte"]');
    qteLabelEl = qteWrap.querySelector('[data-out="qteLabel"]');
    qteCursorEl = qteWrap.querySelector('[data-out="qteCursor"]');
    qteBadgeEl = qteWrap.querySelector('[data-out="qteBadge"]');
  }
  const fallbackNote = root.querySelector('.exv-fallback-note');
  const milestoneMarks = Array.from(root.querySelectorAll('.exv-bar-milestone'));
  const out = {
    day: root.querySelector('[data-out="day"]'),
    au: root.querySelector('[data-out="au"]'),
    km: root.querySelector('[data-out="km"]'),
    delay: root.querySelector('[data-out="delay"]'),
    fill: root.querySelector('[data-out="fill"]'),
    mark: root.querySelector('[data-out="mark"]'),
    pct: root.querySelector('[data-out="pct"]'),
    eta: root.querySelector('[data-out="eta"]'),
    etaLine: root.querySelector('[data-out="etaLine"]'),
    speedCtrlLabel: root.querySelector('[data-out="speedCtrlLabel"]'),
    chatterBar: root.querySelector('[data-out="chatterBar"]'),
    chatterTag: root.querySelector('[data-out="chatterTag"]'),
    chatterMsg: root.querySelector('[data-out="chatterMsg"]'),
    cmdNote: root.querySelector('[data-out="cmdNote"]'),
    cmdFill: root.querySelector('[data-out="cmdFill"]'),
    landRisk: root.querySelector('[data-out="landRisk"]'),
    landConfirm: root.querySelector('[data-out="landConfirm"]'),
    landConfirmMsg: root.querySelector('#exv-land-confirm-msg'),
    ack: root.querySelector('[data-out="ack"]'),
    speed: root.querySelector('[data-out="speed"]'),
    alt: root.querySelector('[data-out="alt"]'),
    s1: root.querySelector('[data-out="s1"]'),
    s2: root.querySelector('[data-out="s2"]'),
    s3: root.querySelector('[data-out="s3"]'),
    state1: root.querySelector('[data-out="state1"]'),
    state2: root.querySelector('[data-out="state2"]'),
    state3: root.querySelector('[data-out="state3"]'),
    rows: root.querySelector('[data-out="rows"]'),
    verdict: root.querySelector('[data-out="verdict"]'),
  };
  const btnSpeed1 = root.querySelector('.exv-speed-btn[data-speed="1"]');
  const btnSpeed5 = root.querySelector('.exv-speed-btn[data-speed="5"]');
  const btnTogglePlay = root.querySelector('[data-act="toggle-play"]');
  const btnBeacon = root.querySelector('[data-act="beacon"]');
  const btnLandNow = root.querySelector('[data-act="land-now"]');
  const btnLandCancel = root.querySelector('[data-act="land-cancel"]');
  const btnLandConfirm = root.querySelector('[data-act="land-confirm"]');
  const btnReplay = root.querySelector('[data-act="replay"]');
  const btnFinish = root.querySelector('[data-act="finish"]');
  const edlCanvas = root.querySelector('.exv-edl-canvas');
  const edlStageWrap = root.querySelector('.exv-edl-stage-wrap');
  const waveDots = root.querySelector('.exv-wave-dots');
  const wavePath = root.querySelector('.exv-wave-path');

  /* ---------- trạng thái ---------- */

  const initCohesion = Number.isFinite(Number(startCohesion)) ? Number(startCohesion) : 70;
  let motionOn = readMotion();
  let destroyed = false;
  let phase = 'cruise';
  let viz = null;                 /* instance createMissionViz nếu nạp được */
  let vizFallback = null;         /* bộ vẽ dự phòng */
  let commandShown = false;
  let beaconDone = false;
  let edlStarted = false;
  let edlDone = false;
  let stageTimers = [];
  let waveRaf = 0;
  let lastFrame = { day: 0, progress: 0, distanceKm: 0, delayMinutes: 0 };

  let crewSession = createCrewSession({ events: [], startCohesion: initCohesion });
  const cohesionBar = crewHost ? mountCrewCohesionBar({ container: crewHost, state: crewSession }) : null;
  let eventsLoaded = false;
  let eventsLoadFailed = false;
  let milestoneIndex = 0;
  let councilOpen = false;
  let councilHandle = null;
  let pendingMilestone = false;
  let failed = false;
  let failedTriggered = false;
  let cruiseSpeed = 5;
  let cruisePaused = false;
  let chatterIdx = 0;
  let chatterTimer = 0;
  let blackoutDispatched = false;

  function emitEdlBlackout(active) {
    const next = Boolean(active);
    if (blackoutDispatched === next) return;
    blackoutDispatched = next;
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('p2:edl-blackout', { detail: { active: next } }));
      }
    } catch {
      /* bỏ qua */
    }
  }

  function renderChatter(animate = false) {
    if (!out.chatterTag || !out.chatterMsg) return;
    const list = getLang() === 'en' ? CHATTER_MSGS.en : CHATTER_MSGS.vi;
    const item = list[chatterIdx % list.length];
    if (!item) return;
    if (animate && readMotion() && out.chatterBar) {
      out.chatterBar.classList.add('is-swapping');
      setTimeout(() => {
        if (destroyed) return;
        out.chatterTag.textContent = item.tag;
        out.chatterMsg.textContent = item.msg;
        out.chatterBar.classList.remove('is-swapping');
      }, 140);
    } else {
      out.chatterTag.textContent = item.tag;
      out.chatterMsg.textContent = item.msg;
    }
  }

  function startChatterTicker() {
    if (chatterTimer) clearInterval(chatterTimer);
    renderChatter(false);
    chatterTimer = setInterval(() => {
      if (destroyed || phase !== 'cruise' || cruisePaused || councilOpen || failed) return;
      chatterIdx = (chatterIdx + 1) % CHATTER_MSGS.vi.length;
      renderChatter(true);
    }, 4200);
  }

  const eventsReady = loadCrewEvents()
    .then((list) => {
      if (destroyed) return [];
      eventsLoaded = true;
      if (!crewSession.order.length) {
        crewSession = createCrewSession({ events: list, startCohesion: crewSession.cohesion });
        if (cohesionBar) cohesionBar.update(crewSession);
      }
      return list;
    })
    .catch(() => {
      eventsLoadFailed = true;
      return [];
    });

  /* ---------- chuyển phần ---------- */

  const chipOf = (name) => root.querySelector(`.exv-chip[data-chip="${name}"]`);

  function setPhase(name) {
    const order = ['cruise', 'command', 'edl', 'summary'];
    const idx = order.indexOf(name);
    phase = name;
    order.forEach((key, i) => {
      const el = phaseEls[key];
      if (!el) return;
      el.hidden = key !== name;
      const chip = chipOf(key);
      if (chip) {
        chip.classList.toggle('is-active', i === idx);
        chip.classList.toggle('is-done', i < idx);
        if (i === idx) chip.setAttribute('aria-current', 'step');
        else chip.removeAttribute('aria-current');
      }
    });
    const innerScroller = root.closest('.p2-stage-inner');
    if (innerScroller) innerScroller.scrollTop = 0;
    const stageScroller = root.closest('.p2-stage');
    if (stageScroller) stageScroller.scrollTop = 0;
    if (qteWrap && name !== 'edl') {
      qteWrap.hidden = true;
    }
    if (name !== 'edl') {
      emitEdlBlackout(false);
    }
    if (edlScene) {
      if (name === 'summary') {
        edlScene.setState({ phase: 'summary', edlStage: 3, milestone: 3, progress: 1, velocity: 0, altitude: 0 });
      } else if (name === 'command') {
        const p = clamp(lastFrame.progress || COMMAND_AT, 0, 1);
        edlScene.setState({
          phase: 'command',
          progress: p,
          velocity: 28.4 - p * 6.2,
          altitude: Math.max(1000, (1 - p) * 225000000),
        });
      } else if (name === 'edl') {
        edlScene.setState({ phase: 'edl', edlStage: Math.max(1, edl.stage || 1), milestone: Math.max(1, edl.stage || 1), progress: edl.t || 0, velocity: edl.speed, altitude: edl.alt });
      } else {
        const p = clamp(lastFrame.progress || 0, 0, 1);
        edlScene.setState({
          phase: 'cruise',
          progress: p,
          velocity: 28.4 - p * 6.2,
          altitude: Math.max(1000, (1 - p) * 225000000),
        });
      }
    }
  }

  /* ---------- PHẦN 1: bản đồ quỹ đạo ---------- */

  function paintStrip(frame) {
    const day = clamp(frame.day || 0, 0, TRANSFER_DAYS);
    const progress = clamp(day / TRANSFER_DAYS, 0, 1);
    const km = Number(frame.distanceKm) || 0;
    const au = km / 149597870.7;
    const delay = Number.isFinite(frame.delayMinutes) ? frame.delayMinutes : delayMinutesFromKm(km);

    out.day.textContent = fmtNum(day, 1);
    out.au.textContent = fmtNum(au, 3);
    out.km.textContent = fmtNum(km, 0);
    out.delay.textContent = fmtNum(delay, 1);
    out.pct.textContent = String(Math.round(progress * 100));
    out.eta.textContent = fmtNum(Math.max(0, TRANSFER_DAYS - day), 1);
    out.fill.style.width = (progress * 100).toFixed(2) + '%';

    if (out.mark) {
      out.mark.style.left = (COMMAND_AT * 100).toFixed(2) + '%';
      out.mark.classList.toggle('is-passed', progress >= COMMAND_AT);
    }
    milestoneMarks.forEach((mark, i) => {
      const m = COUNCIL_MILESTONES[i];
      if (!m) return;
      mark.classList.toggle('is-passed', progress >= m.progress);
    });
    out.fill.classList.toggle('is-past-mark', progress >= COMMAND_AT);
    if (edlScene && (phase === 'cruise' || phase === 'command')) {
      edlScene.setState({
        phase,
        progress,
        velocity: 28.4 - progress * 6.2,
        altitude: Math.max(1000, (1 - progress) * 225000000),
      });
    }
  }

  function syncSpeedUi() {
    const pausedNow = cruisePaused || councilOpen;
    if (btnSpeed1) {
      btnSpeed1.classList.toggle('is-active', cruiseSpeed === 1);
      btnSpeed1.setAttribute('aria-pressed', cruiseSpeed === 1 ? 'true' : 'false');
      btnSpeed1.disabled = councilOpen || failed;
    }
    if (btnSpeed5) {
      btnSpeed5.classList.toggle('is-active', cruiseSpeed === 5);
      btnSpeed5.setAttribute('aria-pressed', cruiseSpeed === 5 ? 'true' : 'false');
      btnSpeed5.disabled = councilOpen || failed;
    }
    if (btnTogglePlay) {
      btnTogglePlay.classList.toggle('is-paused', pausedNow);
      btnTogglePlay.setAttribute('aria-pressed', pausedNow ? 'true' : 'false');
      btnTogglePlay.textContent = pausedNow ? t('play') : t('pause');
      btnTogglePlay.disabled = councilOpen || failed;
    }
  }

  function pauseCruise() {
    if (viz && typeof viz.pause === 'function') viz.pause();
    if (vizFallback) vizFallback.pause();
  }

  function resumeCruise() {
    if (destroyed || commandShown || councilOpen || failed || cruisePaused) return;
    if (viz && typeof viz.resume === 'function') viz.resume();
    if (vizFallback) vizFallback.resume();
  }

  function setCruiseSpeed(mult) {
    const m = Number(mult) === 1 ? 1 : 5;
    cruiseSpeed = m;
    if (viz && typeof viz.setSpeed === 'function') viz.setSpeed(m);
    if (vizFallback && typeof vizFallback.setSpeed === 'function') vizFallback.setSpeed(m);
    syncSpeedUi();
  }

  function toggleCruisePause() {
    if (destroyed || commandShown || councilOpen || failed) return;
    cruisePaused = !cruisePaused;
    if (cruisePaused) pauseCruise();
    else resumeCruise();
    syncSpeedUi();
  }

  function closeActiveCouncil() {
    councilOpen = false;
    pendingMilestone = false;
    if (councilHandle && typeof councilHandle.destroy === 'function') {
      try { councilHandle.destroy(); } catch { /* ignore */ }
    }
    councilHandle = null;
  }

  function triggerMutinyFailure() {
    if (destroyed || failedTriggered) return;
    failedTriggered = true;
    failed = true;
    closeActiveCouncil();
    stopCruise();
    syncSpeedUi();

    let handled = false;
    if (engine && typeof engine.forceFailure === 'function') {
      try {
        const res = engine.forceFailure('mutiny');
        if (res) handled = true;
      } catch {
        handled = false;
      }
    }
    if (!handled) {
      try {
        window.dispatchEvent(new CustomEvent('mission:failed', {
          detail: {
            reason: 'mutiny',
            endingId: 'mutiny',
            cohesion: crewSession ? crewSession.cohesion : 0,
            turns: crewSession ? crewSession.turn : 0,
          },
        }));
      } catch {
        /* ignore */
      }
    }
  }

  function openMilestone(milestone) {
    if (destroyed || commandShown || councilOpen || failed || pendingMilestone) return;
    pendingMilestone = true;
    councilOpen = true;
    pauseCruise();
    syncSpeedUi();

    const targetDay = milestone.progress * TRANSFER_DAYS;
    if (viz && typeof viz.setDay === 'function' && (lastFrame.day || 0) > targetDay + 0.05) {
      viz.setDay(targetDay);
    }
    if (vizFallback && (lastFrame.day || 0) > targetDay + 0.05) {
      vizFallback.setDay(targetDay);
    }

    const showModal = () => {
      pendingMilestone = false;
      if (destroyed || commandShown || failed) {
        councilOpen = false;
        syncSpeedUi();
        return;
      }
      const prefPhases = milestone.phase === 'approach'
        ? ['approach', 'cruise']
        : ['cruise', 'approach'];
      const ev = pickCrewEvent(crewSession, prefPhases);
      if (!ev) {
        councilOpen = false;
        syncSpeedUi();
        resumeCruise();
        return;
      }

      const innerScroller = root.closest('.p2-stage-inner');
      if (innerScroller) innerScroller.scrollTop = 0;
      const stageScroller = root.closest('.p2-stage');
      if (stageScroller) stageScroller.scrollTop = 0;

      councilHandle = openCrewCouncil({
        container: root,
        event: ev,
        cohesion: crewSession.cohesion,
        state: crewSession,
        onChoiceApplied() {
          if (cohesionBar) cohesionBar.update(crewSession);
        },
        onChoose() {
          councilHandle = null;
          councilOpen = false;
          if (destroyed) return;
          if (cohesionBar) cohesionBar.update(crewSession);
          if (isMutinyState(crewSession)) {
            triggerMutinyFailure();
            return;
          }
          syncSpeedUi();
          resumeCruise();
        },
      });
    };

    if (eventsLoaded || eventsLoadFailed) {
      showModal();
    } else {
      eventsReady.then(showModal);
    }
  }

  function onFrame(frame) {
    if (destroyed) return;
    lastFrame = Object.assign({}, lastFrame, frame);
    paintStrip(lastFrame);
    if (phase !== 'cruise' || commandShown || councilOpen || failed || pendingMilestone) return;

    const prog = frame.progress || 0;
    if (milestoneIndex < COUNCIL_MILESTONES.length && prog >= COUNCIL_MILESTONES[milestoneIndex].progress) {
      const milestone = COUNCIL_MILESTONES[milestoneIndex];
      milestoneIndex += 1;
      openMilestone(milestone);
      return;
    }

    if (prog >= COMMAND_AT) {
      enterCommand();
    }
  }

  /* Bộ vẽ dự phòng, chỉ dùng khi không nạp được mission-viz.js. Cùng
     phong cách: nền tối, quỹ đạo mảnh, tàu là điểm hổ phách, không
     cần tương tác vì app thật luôn có module chính. */
  function makeFallbackViz(host) {
    const wrap = document.createElement('div');
    wrap.className = 'exv-fallback';
    wrap.innerHTML = '<canvas class="exv-fallback-canvas" aria-hidden="true"></canvas>';
    host.appendChild(wrap);
    const canvas = wrap.querySelector('canvas');
    const ctx = canvas.getContext('2d');

    let w = 0;
    let h = 0;
    let dpr = 1;
    let day = 0;
    let speedMult = cruiseSpeed;
    let playing = !cruisePaused && !councilOpen;
    let raf = 0;
    let lastTs = 0;

    function resize() {
      const rect = wrap.getBoundingClientRect();
      w = Math.max(240, rect.width);
      h = Math.round(clamp(w * 0.56, 220, 520));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function draw() {
      const cx = w / 2;
      const cy = h / 2;
      const rMars = Math.min(w, h) * 0.34;
      const rEarth = rMars * 0.656;
      const p = clamp(day / TRANSFER_DAYS, 0, 1);

      ctx.clearRect(0, 0, w, h);

      /* sao nền, cố định để không nhấp nháy khi máy yếu */
      ctx.save();
      for (let i = 0; i < 60; i++) {
        const sx = ((i * 97) % 1000) / 1000 * w;
        const sy = ((i * 191) % 1000) / 1000 * h;
        ctx.globalAlpha = 0.12 + ((i * 37) % 40) / 100;
        ctx.fillStyle = '#cfdcea';
        ctx.fillRect(sx, sy, 1, 1);
      }
      ctx.restore();

      /* quỹ đạo */
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(79, 184, 201, .28)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rEarth, rEarth, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(217, 105, 79, .34)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rMars, rMars, 0, 0, Math.PI * 2);
      ctx.stroke();

      /* Mặt Trời */
      const sunGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 26);
      sunGrad.addColorStop(0, 'rgba(232, 163, 61, .95)');
      sunGrad.addColorStop(0.45, 'rgba(232, 163, 61, .35)');
      sunGrad.addColorStop(1, 'rgba(232, 163, 61, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8a33d';
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();

      /* hai hành tinh, góc pha đơn giản tăng theo ngày */
      const aEarth = -Math.PI / 2 + 0.0;
      const aMars = -Math.PI / 2 + (30 + p * 190) * Math.PI / 180;
      const ex = cx + Math.cos(aEarth) * rEarth;
      const ey = cy + Math.sin(aEarth) * rEarth;
      const mx = cx + Math.cos(aMars) * rMars;
      const my = cy + Math.sin(aMars) * rMars;

      ctx.fillStyle = '#4fb8c9';
      ctx.beginPath();
      ctx.arc(ex, ey, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d9694f';
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.fill();

      /* đường chuyển tiếp: cung nối Trái Đất tới Sao Hỏa */
      ctx.strokeStyle = 'rgba(232, 163, 61, .55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.quadraticCurveTo(cx + (mx - cx) * 0.32, cy + (my - cy) * 0.32 - rMars * 0.42, mx, my);
      ctx.stroke();
      ctx.setLineDash([]);

      /* tàu chạy dọc đường chuyển tiếp */
      const bez = (a, b, c, u) => (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;
      const bx = bez(ex, cx + (mx - cx) * 0.32, mx, p);
      const by = bez(ey, cy + (my - cy) * 0.32 - rMars * 0.42, my, p);
      ctx.fillStyle = '#e8a33d';
      ctx.shadowColor = 'rgba(232, 163, 61, .85)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    function tick(ts) {
      if (destroyed) return;
      raf = requestAnimationFrame(tick);
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.12, (ts - lastTs) / 1000);
      lastTs = ts;
      if (!playing) return;
      day += dt * 2 * speedMult;
      if (day >= TRANSFER_DAYS) day = TRANSFER_DAYS;
      draw();
      onFrame({
        day,
        progress: day / TRANSFER_DAYS,
        distanceKm: EARTH_MARS_PEAK_KM * (0.55 + 0.45 * Math.sin(Math.PI * (day / TRANSFER_DAYS))),
      });
    }

    let roRaf = 0;
    const ro = new ResizeObserver(() => {
      if (roRaf) cancelAnimationFrame(roRaf);
      roRaf = requestAnimationFrame(() => {
        roRaf = 0;
        if (!destroyed) resize();
      });
    });
    ro.observe(wrap);
    resize();
    raf = requestAnimationFrame(tick);

    return {
      setDay(v) {
        day = clamp(Number(v) || 0, 0, TRANSFER_DAYS);
        draw();
      },
      setSpeed(m) {
        const val = Number(m);
        if (Number.isFinite(val) && val > 0) speedMult = val;
      },
      pause() {
        playing = false;
      },
      resume() {
        playing = true;
      },
      isPlaying() {
        return playing;
      },
      destroy() {
        cancelAnimationFrame(raf);
        if (roRaf) cancelAnimationFrame(roRaf);
        ro.disconnect();
        wrap.remove();
      },
    };
  }

  function startCruise() {
    /* Thử nạp module bản đồ thật. Nạp động để trang vẫn chạy được
       khi file chưa có, và để lỗi mạng không làm hỏng cả bước. */
    syncSpeedUi();
    import('../mission-viz.js')
      .then((mod) => {
        if (destroyed || !mod || typeof mod.createMissionViz !== 'function') {
          throw new Error('mission-viz không xuất createMissionViz');
        }
        viz = mod.createMissionViz({
          container: vizHost,
          lang: getLang() === 'en' ? 'en' : 'vi',
          onFrame,
        });
        /* Bản đồ thật cần được resume tường minh để tàu chạy qua các mốc
           hội ý (sao nền vẫn đứng yên theo cài đặt reduced motion). */
        if (typeof viz.setSpeed === 'function') viz.setSpeed(cruiseSpeed);
        if (!cruisePaused && !councilOpen && !commandShown && !failed && typeof viz.resume === 'function') {
          viz.resume();
        }
        syncSpeedUi();
      })
      .catch(() => {
        if (destroyed) return;
        vizFallback = makeFallbackViz(vizHost);
        vizFallback.setSpeed(cruiseSpeed);
        if (cruisePaused || councilOpen || commandShown || failed) vizFallback.pause();
        fallbackNote.hidden = false;
        fallbackNote.textContent = getLang() === 'en'
          ? 'Full trajectory map could not load; using simplified view.'
          : 'Bản đồ quỹ đạo đầy đủ chưa nạp được, đang dùng bản vẽ rút gọn.';
        syncSpeedUi();
      });
  }

  /* ---------- PHẦN 2: truyền lệnh ---------- */

  function stopCruise() {
    if (viz && typeof viz.pause === 'function') viz.pause();
    if (vizFallback) vizFallback.pause();
  }

  function enterCommand() {
    if (commandShown || failed) return;
    closeActiveCouncil();
    commandShown = true;
    stopCruise();
    setPhase('command');
    /* Đọc lại công tắc chuyển động ngay tại thời điểm này: người chơi
       có thể đã tắt chuyển động trong lúc đang bay. */
    motionOn = readMotion();

    const delay = Number(lastFrame.delayMinutes);
    const mins = Number.isFinite(delay) && delay > 0
      ? fmtNum(delay, 1)
      : fmtNum(delayMinutesFromKm(lastFrame.distanceKm || 0), 1);
    out.cmdNote.textContent = fill(t('cmdNote'), { min: mins });

    startWave();
  }

  /* Sóng lệnh: chấm sáng chạy dọc đường cong SVG, chạy tới khi bật
     đèn hiệu thì thôi. Tắt chuyển động thì rải chấm tĩnh. */
  function startWave() {
    if (!waveDots || !wavePath) return;

    const count = motionOn ? 7 : 11;
    waveDots.innerHTML = '';
    const dots = [];
    for (let i = 0; i < count; i++) {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('r', i % 3 === 0 ? '3.6' : '2.4');
      c.setAttribute('class', 'exv-wave-dot');
      waveDots.appendChild(c);
      dots.push(c);
    }

    const pathEl = wavePath;
    let len = 620;
    try {
      if (typeof pathEl.getTotalLength === 'function') len = pathEl.getTotalLength() || len;
    } catch {
      len = 620;
    }

    if (!motionOn) {
      dots.forEach((c, i) => {
        const u = (i + 0.5) / count;
        placeDot(c, u * len, u);
      });
      return;
    }

    let t0 = 0;
    function step(ts) {
      if (destroyed || beaconDone) return;
      if (!t0) t0 = ts;
      const elapsed = (ts - t0) / 1000;
      const SPEED = 150;          /* pixel mỗi giây trên đường cong */

      dots.forEach((c, i) => {
        const offset = (elapsed * SPEED + (i * len) / count) % (len * 1.05);
        const at = clamp(offset, 0, len);
        placeDot(c, at, at / len);
      });

      waveRaf = requestAnimationFrame(step);
    }

    function placeDot(circle, at, u) {
      let pt = { x: 0, y: 0 };
      try {
        pt = pathEl.getPointAtLength(at);
      } catch {
        pt = { x: 96 + u * 452, y: 176 - Math.sin(u * Math.PI) * 130 };
      }
      circle.setAttribute('cx', pt.x.toFixed(1));
      circle.setAttribute('cy', pt.y.toFixed(1));
      /* chấm đậm dần khi tới gần Sao Hỏa, như tín hiệu yếu dần */
      circle.setAttribute('opacity', (0.35 + u * 0.6).toFixed(2));
    }

    waveRaf = requestAnimationFrame(step);

    /* thanh tiến trình gửi lệnh, chạy song song cho có nhịp */
    if (motionOn) {
      let p = 0;
      const timer = setInterval(() => {
        if (destroyed || beaconDone) {
          clearInterval(timer);
          return;
        }
        p = Math.min(1, p + 0.03);
        out.cmdFill.style.width = (p * 100).toFixed(1) + '%';
      }, 120);
      stageTimers.push(() => clearInterval(timer));
    } else {
      out.cmdFill.style.width = '100%';
    }
  }

  function onBeacon() {
    if (beaconDone || failed) return;
    beaconDone = true;
    if (waveRaf) cancelAnimationFrame(waveRaf);
    waveRaf = 0;
    out.cmdFill.style.width = '100%';
    out.ack.hidden = false;
    out.ack.textContent = t('cmdAck');
    btnBeacon.disabled = true;
    btnBeacon.classList.add('is-done');
    if (btnLandNow) {
      btnLandNow.disabled = true;
      btnLandNow.setAttribute('aria-expanded', 'false');
    }
    if (out.landConfirm) out.landConfirm.hidden = true;

    if (engine && typeof engine.completeMarsGroundPrep === 'function') {
      try {
        engine.completeMarsGroundPrep();
      } catch {
        /* engine hỏng thì vẫn cho chơi tiếp, app sẽ báo */
      }
    }

    const wait = motionOn ? 900 : 120;
    const id = setTimeout(() => { if (!destroyed) enterEdl(); }, wait);
    stageTimers.push(() => clearTimeout(id));
  }

  /* ---------- PHẦN 3: hạ cánh EDL ---------- */

  const EDL_STAGES = [
    { key: 1, from: 1500, to: 400, altFrom: 12000, altTo: 2200 },
    { key: 2, from: 400, to: 20, altFrom: 2200, altTo: 12 },
    { key: 3, from: 20, to: 0, altFrom: 12, altTo: 0 },
  ];

  /* Trạng thái vẽ của cảnh hạ cánh. Một nguồn sự thật duy nhất cho
     cả hoạt ảnh lẫn số liệu chữ, để hai bên không lệch nhau. */
  const edl = {
    stage: 0,           /* 0 chưa chạy, 1..3 mốc, 4 xong */
    t: 0,               /* tiến trình trong mốc, 0..1 */
    speed: 1500,
    alt: 12000,
    chute: 0,           /* độ mở dù, 0..1 */
    flame: 0,           /* độ mạnh lửa, 0..1 */
    dust: 0,            /* độ cuộn bụi, 0..1 */
    landed: false,
  };

  let edlRaf = 0;
  let edlLastTs = 0;
  let edlCtx = null;
  let edlW = 0;
  let edlH = 0;
  let dustParts = [];

  function buildDust() {
    dustParts = [];
    for (let i = 0; i < 46; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      dustParts.push({
        side,
        d: 0.1 + Math.random() * 0.9,
        speed: 0.35 + Math.random() * 0.6,
        r: 2 + Math.random() * 7,
        life: 0.5 + Math.random() * 0.5,
      });
    }
  }
  buildDust();

  function sizeEdlCanvas() {
    if (edlScene) return;
    const rect = edlStageWrap.getBoundingClientRect();
    const w = Math.max(260, rect.width || 640);
    const h = Math.round(clamp(w * 0.5, 200, 400));
    edlW = w;
    edlH = h;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    edlCanvas.width = Math.round(w * dpr);
    edlCanvas.height = Math.round(h * dpr);
    edlCanvas.style.width = w + 'px';
    edlCanvas.style.height = h + 'px';
    edlCtx = edlCanvas.getContext('2d');
    edlCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawEdl();
  }

  function drawEdl() {
    if (!edlCtx) return;
    const ctx = edlCtx;
    const w = edlW;
    const h = edlH;
    const groundY = h * 0.82;
    const cx = w / 2;

    ctx.clearRect(0, 0, w, h);

    /* bầu trời Sao Hỏa: nâu đỏ ở chân trời, tối dần lên cao */
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, '#0a0806');
    sky.addColorStop(0.55, '#180d09');
    sky.addColorStop(0.86, '#3a1a10');
    sky.addColorStop(1, '#5a2a17');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, groundY);

    /* sao mờ trên cao */
    ctx.save();
    for (let i = 0; i < 34; i++) {
      const sx = ((i * 137) % 997) / 997 * w;
      const sy = ((i * 211) % 431) / 431 * groundY * 0.72;
      ctx.globalAlpha = 0.1 + ((i * 29) % 35) / 130;
      ctx.fillStyle = '#d8e4f0';
      ctx.fillRect(sx, sy, 1, 1);
    }
    ctx.restore();

    /* mặt đất: lớp nâu đỏ, có vệt sáng nơi đèn hiệu */
    const soil = ctx.createLinearGradient(0, groundY, 0, h);
    soil.addColorStop(0, '#4a2316');
    soil.addColorStop(0.35, '#2c130c');
    soil.addColorStop(1, '#140806');
    ctx.fillStyle = soil;
    ctx.fillRect(0, groundY, w, h - groundY);

    /* đường chân trời */
    ctx.strokeStyle = 'rgba(232, 163, 61, .22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 0.5);
    ctx.lineTo(w, groundY + 0.5);
    ctx.stroke();

    /* đèn hiệu bãi đáp ở bên trái, nhấp nháy rất nhẹ */
    const beaconX = cx + Math.min(150, w * 0.28);
    const pulse = motionOn ? 0.55 + 0.45 * Math.sin(Date.now() / 520) : 1;
    const bg = ctx.createRadialGradient(beaconX, groundY - 4, 0, beaconX, groundY - 4, 34);
    bg.addColorStop(0, `rgba(111, 191, 138, ${(0.5 * pulse).toFixed(3)})`);
    bg.addColorStop(1, 'rgba(111, 191, 138, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(beaconX, groundY - 4, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6fbf8a';
    ctx.fillRect(beaconX - 2, groundY - 14, 4, 14);

    /* vị trí tàu: độ cao đổi thành cao độ trên khung vẽ */
    const altNorm = clamp(edl.alt / 12000, 0, 1);
    const craftY = groundY - 26 - altNorm * (groundY - 78);
    const craftX = cx - clamp((1 - altNorm) * 26, 0, 26);

    /* dù: hình bán cầu, mở dần theo edl.chute */
    if (edl.chute > 0.02) {
      const open = edl.chute;
      const r = 34 * open + 8;
      const cy = craftY - 46 - 18 * open;
      ctx.strokeStyle = `rgba(234, 241, 248, ${(0.30 + 0.55 * open).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      /* dây treo */
      for (let i = -2; i <= 2; i++) {
        const tx = craftX + i * (r * 0.34);
        ctx.beginPath();
        ctx.moveTo(tx, cy + r * 0.15);
        ctx.lineTo(craftX, craftY - 6);
        ctx.stroke();
      }
      /* vành dù */
      const canopy = ctx.createLinearGradient(0, cy - r * 0.7, 0, cy + r * 0.3);
      canopy.addColorStop(0, 'rgba(231, 197, 154, .92)');
      canopy.addColorStop(1, 'rgba(158, 112, 72, .82)');
      ctx.fillStyle = canopy;
      ctx.beginPath();
      ctx.ellipse(craftX, cy, r, r * 0.62, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(74, 46, 28, .85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(craftX, cy, r, r * 0.62, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      /* vạch chia trên vành dù */
      ctx.strokeStyle = 'rgba(74, 46, 28, .5)';
      for (let i = 1; i < 4; i++) {
        const u = i / 4;
        const px = craftX - r + u * 2 * r;
        ctx.beginPath();
        ctx.moveTo(px, cy);
        ctx.lineTo(craftX + (px - craftX) * 0.86, cy - r * 0.52);
        ctx.stroke();
      }
    }

    /* lửa động cơ hãm: hai tia phụt xuống, dài theo edl.flame */
    if (edl.flame > 0.02) {
      const f = edl.flame;
      const flick = motionOn ? 0.82 + Math.random() * 0.36 : 1;
      const len = 18 + 44 * f * flick;
      const glow = ctx.createRadialGradient(craftX, craftY + 12, 0, craftX, craftY + 12, 26 + 34 * f);
      glow.addColorStop(0, 'rgba(232, 163, 61, .55)');
      glow.addColorStop(0.5, 'rgba(217, 105, 79, .22)');
      glow.addColorStop(1, 'rgba(217, 105, 79, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(craftX, craftY + 12, 26 + 34 * f, 0, Math.PI * 2);
      ctx.fill();

      [-9, 9].forEach((dx) => {
        const fg = ctx.createLinearGradient(0, craftY + 6, 0, craftY + 6 + len);
        fg.addColorStop(0, 'rgba(255, 241, 214, .95)');
        fg.addColorStop(0.4, 'rgba(232, 163, 61, .85)');
        fg.addColorStop(1, 'rgba(217, 105, 79, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(craftX + dx - 5, craftY + 6);
        ctx.lineTo(craftX + dx + 5, craftY + 6);
        ctx.lineTo(craftX + dx + 1, craftY + 6 + len);
        ctx.lineTo(craftX + dx - 1, craftY + 6 + len);
        ctx.closePath();
        ctx.fill();
      });
    }

    /* bụi cuộn lên khi chạm đất */
    if (edl.dust > 0.01) {
      dustParts.forEach((p) => {
        const d = clamp(edl.dust * p.speed * 2.6 - p.d * 0.5, 0, 1);
        if (d <= 0) return;
        const x = craftX + p.side * d * (60 + p.r * 10);
        const y = groundY - d * 14 - p.r * 0.4;
        const a = (1 - d) * p.life * 0.55;
        const g = ctx.createRadialGradient(x, y, 0, x, y, p.r * (1 + d));
        g.addColorStop(0, `rgba(196, 138, 104, ${a.toFixed(3)})`);
        g.addColorStop(1, 'rgba(196, 138, 104, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, p.r * (1 + d), 0, Math.PI * 2);
        ctx.fill();
      });
    }

    /* thân tàu: hình nón cụt, chân đáp ba chân khi đã chạm */
    ctx.fillStyle = edl.landed ? '#d5dde8' : '#c3cedb';
    ctx.beginPath();
    ctx.moveTo(craftX - 13, craftY + 6);
    ctx.lineTo(craftX + 13, craftY + 6);
    ctx.lineTo(craftX + 8, craftY - 14);
    ctx.lineTo(craftX - 8, craftY - 14);
    ctx.closePath();
    ctx.fill();
    /* nắp trên */
    ctx.fillStyle = '#8f9dad';
    ctx.beginPath();
    ctx.moveTo(craftX - 8, craftY - 14);
    ctx.lineTo(craftX + 8, craftY - 14);
    ctx.lineTo(craftX, craftY - 21);
    ctx.closePath();
    ctx.fill();
    /* chân đáp */
    if (edl.landed) {
      ctx.strokeStyle = '#8f9dad';
      ctx.lineWidth = 1.6;
      [-1, 1].forEach((s) => {
        ctx.beginPath();
        ctx.moveTo(craftX + s * 10, craftY + 2);
        ctx.lineTo(craftX + s * 17, groundY - 1);
        ctx.stroke();
      });
    }
    /* tia sáng nhỏ trên thân, đủ để thấy tàu đang nghiêng nhẹ */
    ctx.strokeStyle = 'rgba(232, 163, 61, .7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(craftX - 6, craftY - 2);
    ctx.lineTo(craftX + 6, craftY - 2);
    ctx.stroke();
  }

  const qteState = {
    stageKey: 0,
    open: false,
    resolved: false,
    perfect: false,
  };

  function qtePromptText(stageKey) {
    if (stageKey === 1) return t('qteStage1');
    if (stageKey === 2) return t('qteStage2');
    return t('qteStage3');
  }

  function showQteBadge(isPerfect) {
    if (!qteWrap || !qteBtn || !qteBadgeEl) return;
    qteWrap.hidden = false;
    qteBtn.hidden = true;
    qteBadgeEl.hidden = false;
    qteBadgeEl.classList.toggle('is-perfect', Boolean(isPerfect));
    qteBadgeEl.classList.toggle('is-auto', !isPerfect);
    qteBadgeEl.textContent = isPerfect ? t('qtePerfect') : t('qteAuto');
  }

  function triggerEdlQte(manual) {
    if (!qteState.open || qteState.resolved || phase !== 'edl' || edlDone || failed) return;
    qteState.resolved = true;
    qteState.open = false;
    qteState.perfect = Boolean(manual);

    if (manual) {
      if (typeof window !== 'undefined') {
        window.__p2EdlPerfectCount = (window.__p2EdlPerfectCount || 0) + 1;
      }
      try { playUiConfirm(); } catch { /* bỏ qua */ }
      try { window.__smdgShake?.('light'); } catch { /* bỏ qua */ }
      const stEl = root.querySelector(`.exv-stage[data-stage="${qteState.stageKey}"]`);
      if (stEl) {
        stEl.classList.add('is-synced');
        stEl.dataset.synced = '1';
        const stateEl = stEl.querySelector('.exv-stage-state');
        if (stateEl) stateEl.textContent = t('stageSynced');
      }
      showQteBadge(true);
    } else {
      try { playUiToggle(true); } catch { /* bỏ qua */ }
      showQteBadge(false);
    }

    /* Chuyển ngay trạng thái trực quan của EDL Canvas khi mốc được kích hoạt */
    if (qteState.stageKey === 1) {
      emitEdlBlackout(false);
    }
    if (edlScene) {
      const nextSceneStage = qteState.stageKey === 1 ? 2 : 3;
      const nextSceneProg = qteState.stageKey === 1 ? 0.15 : qteState.stageKey === 2 ? 0.28 : 0.92;
      edlScene.setState({
        phase: 'edl',
        edlStage: nextSceneStage,
        milestone: qteState.stageKey,
        progress: nextSceneProg,
        velocity: edl.speed,
        altitude: edl.alt,
      });
    }
  }

  function onQteBtnClick(ev) {
    ev.preventDefault();
    triggerEdlQte(true);
  }

  function onEdlKeyDown(ev) {
    if (destroyed || phase !== 'edl' || !qteState.open || qteState.resolved) return;
    if (ev.code !== 'Space' && ev.key !== ' ') return;
    const tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    ev.preventDefault();
    ev.stopPropagation();
    triggerEdlQte(true);
  }

  function stageLabel(key, text) {
    const el = root.querySelector(`.exv-stage[data-stage="${key}"]`);
    if (!el) return;
    const stateEl = el.querySelector('.exv-stage-state');
    const isDone = text === t('done');
    const isRunning = text === t('running');
    if (stateEl) {
      if (el.dataset.synced === '1' && (isDone || isRunning)) {
        stateEl.textContent = t('stageSynced');
      } else {
        stateEl.textContent = text;
      }
    }
    el.classList.toggle('is-running', isRunning);
    el.classList.toggle('is-done', isDone);
  }

  function paintEdlNumbers() {
    out.speed.textContent = fmtNum(edl.speed, 0);
    out.alt.textContent = fmtNum(edl.alt, 0);
    /* Mỗi dòng mốc ghi rõ cặp tốc độ đầu và cuối. Dòng đang chạy
       hiện thêm con số tức thời, để mắt bám được con số đang tụt chứ
       không chỉ thấy một cặp số tĩnh. */
    const st = EDL_STAGES;
    const live = (i) => (edl.stage === i + 1 ? ` · ${fmtNum(edl.speed, 0)}` : '');
    out.s1.textContent = `${fmtNum(st[0].from)} → ${fmtNum(st[0].to)}${live(0)}`;
    out.s2.textContent = `${fmtNum(st[1].from)} → ${fmtNum(st[1].to)}${live(1)}`;
    out.s3.textContent = `${fmtNum(st[2].from)} → ${fmtNum(st[2].to)}${live(2)}`;
  }

  function applyStageValues(stageIndex, localT) {
    const s = EDL_STAGES[stageIndex];
    edl.speed = s.from + (s.to - s.from) * localT;
    edl.alt = s.altFrom + (s.altTo - s.altFrom) * localT;
    /* Dù mở hết ở mốc 1. Sang mốc 2 thì cắt dù dần, vì tàu đã bật
       động cơ hãm và dù không còn tác dụng. Mốc 3 không còn dù. */
    if (stageIndex === 0) edl.chute = clamp(localT * 1.6, 0, 1);
    else if (stageIndex === 1) edl.chute = clamp(1 - localT * 2, 0, 1);
    else edl.chute = 0;
    edl.flame = stageIndex === 1 ? clamp(localT * 2.2, 0, 1) : stageIndex === 2 ? clamp(1 - localT * 2.4, 0, 1) : 0;
    edl.dust = stageIndex === 2 ? clamp(localT * 1.5, 0, 1) : 0;
    edl.landed = stageIndex === 2 && localT >= 0.999;
  }

  function runStage(index) {
    const key = index + 1;
    edl.stage = key;
    edl.t = 0;
    qteState.stageKey = key;
    qteState.open = false;
    qteState.resolved = false;
    qteState.perfect = false;
    if (qteWrap && qteBtn && qteBadgeEl && qteLabelEl) {
      qteWrap.hidden = true;
      qteBtn.hidden = false;
      qteBadgeEl.hidden = true;
      qteLabelEl.textContent = qtePromptText(key);
    }
    if (index === 0) emitEdlBlackout(true);
    stageLabel(key, t('running'));

    const start = performance.now();

    function frame(now) {
      if (destroyed) return;
      const elapsed = now - start;
      const u = clamp(elapsed / STAGE_MS, 0, 1);
      edl.t = u;
      applyStageValues(index, u);
      paintEdlNumbers();
      if (!edlScene) drawEdl();

      if (!qteState.resolved) {
        if (u >= QTE_OPEN_AT && u < QTE_CLOSE_AT) {
          if (!qteState.open) {
            qteState.open = true;
            if (qteWrap && qteBtn && qteBadgeEl && qteLabelEl) {
              qteLabelEl.textContent = qtePromptText(key);
              qteBtn.hidden = false;
              qteBadgeEl.hidden = true;
              qteWrap.hidden = false;
            }
          }
          if (qteCursorEl) {
            const pct = clamp((u - QTE_OPEN_AT) / (QTE_CLOSE_AT - QTE_OPEN_AT), 0, 1) * 100;
            qteCursorEl.style.left = pct.toFixed(1) + '%';
          }
        } else if (u >= QTE_CLOSE_AT) {
          triggerEdlQte(false);
        }
      }

      if (edlScene) {
        let visualStage = 1;
        let visualProg = u;
        if (index === 0) {
          if (qteState.resolved) {
            visualStage = 2;
            visualProg = clamp((u - 0.15) / 0.85, 0.08, 0.55);
          } else {
            visualStage = 1;
            visualProg = clamp(u / QTE_CLOSE_AT, 0, 1);
          }
        } else if (index === 1) {
          if (qteState.resolved) {
            visualStage = 3;
            visualProg = clamp(0.18 + u * 0.34, 0.18, 0.52);
          } else {
            visualStage = 2;
            visualProg = clamp(0.55 + u * 0.45, 0.55, 1);
          }
        } else {
          visualStage = 3;
          visualProg = qteState.resolved ? clamp(0.65 + u * 0.35, 0.88, 1) : clamp(0.52 + u * 0.42, 0.52, 0.92);
        }
        edlScene.setState({
          phase: 'edl',
          edlStage: visualStage,
          milestone: key,
          progress: visualProg,
          velocity: edl.speed,
          altitude: edl.alt,
        });
      }

      if (u < 1) {
        edlRaf = requestAnimationFrame(frame);
        return;
      }
      stageLabel(key, t('done'));
      const el = root.querySelector(`.exv-stage[data-stage="${key}"]`);
      if (el) el.classList.add('is-done');

      if (index < 2) {
        const id = setTimeout(() => { if (!destroyed) runStage(index + 1); }, motionOn ? 240 : 0);
        stageTimers.push(() => clearTimeout(id));
      } else {
        finishEdl();
      }
    }

    edlRaf = requestAnimationFrame(frame);
  }

  function applyAllInstant() {
    /* Tắt chuyển động: dựng luôn cả ba mốc với số cuối, kèm nhãn.
       Không có hoạt ảnh nhưng mọi thông tin vẫn đủ. */
    EDL_STAGES.forEach((s, i) => {
      applyStageValues(i, 1);
      stageLabel(i + 1, t('done'));
      const el = root.querySelector(`.exv-stage[data-stage="${i + 1}"]`);
      if (el) el.classList.add('is-done');
    });
    edl.stage = 3;
    edl.t = 1;
    edl.speed = 0;
    edl.alt = 0;
    edl.chute = 0;
    edl.flame = 0;
    edl.dust = 1;
    edl.landed = true;
    emitEdlBlackout(false);
    if (qteWrap) qteWrap.hidden = true;
    paintEdlNumbers();
    if (!edlScene) drawEdl();
    if (edlScene) {
      edlScene.setState({ phase: 'edl', edlStage: 3, milestone: 3, progress: 1, velocity: 0, altitude: 0 });
    }
    /* Giữ khung hình chạm đất lại một nhịp ngắn rồi sang bảng tổng kết. */
    const id = setTimeout(() => { if (!destroyed && !failed) finishEdl(); }, 250);
    stageTimers.push(() => clearTimeout(id));
  }

  function enterEdl() {
    if (edlStarted || failed) return;
    edlStarted = true;
    if (typeof window !== 'undefined') {
      window.__p2EdlPerfectCount = 0;
    }
    motionOn = readMotion();
    setPhase('edl');
    sizeEdlCanvas();
    if (!motionOn) {
      applyAllInstant();
      return;
    }
    emitEdlBlackout(true);
    if (edlScene) {
      edlScene.setState({ phase: 'edl', edlStage: 1, milestone: 1, progress: 0, velocity: 1500, altitude: 12000 });
    }
    const id = setTimeout(() => { if (!destroyed && !failed) runStage(0); }, 260);
    stageTimers.push(() => clearTimeout(id));
  }

  function finishEdl() {
    if (edlDone || failed) return;
    edlDone = true;
    qteState.open = false;
    emitEdlBlackout(false);
    if (qteWrap) qteWrap.hidden = true;
    if (edlRaf) cancelAnimationFrame(edlRaf);
    edlRaf = 0;
    if (!edlScene) drawEdl();

    const wait = motionOn ? 700 : 120;
    const id = setTimeout(() => {
      if (destroyed || failed) return;
      renderSummary();
      setPhase('summary');
      try {
        window.dispatchEvent(new CustomEvent('p2:edl-finished', {
          detail: {
            cohesion: crewSession ? crewSession.cohesion : null,
            turns: crewSession ? crewSession.turn : 0,
          },
        }));
      } catch {
        /* ignore */
      }
      if (!destroyed) waitForComparison(0);
    }, wait);
    stageTimers.push(() => clearTimeout(id));
  }

  let cmpTimer = 0;

  function waitForComparison(tries) {
    if (destroyed || tries > 12) return;
    const cmp = readComparison();
    if (cmp) {
      renderSummary();
      return;
    }
    cmpTimer = setTimeout(() => {
      if (destroyed) return;
      waitForComparison(tries + 1);
    }, 250);
    stageTimers.push(() => clearTimeout(cmpTimer));
  }

  /* ---------- bảng tổng kết ---------- */

  function readComparison() {
    if (!engine || typeof engine.getState !== 'function') return null;
    let state = null;
    try {
      state = engine.getState();
    } catch {
      return null;
    }
    return (state && state.comparison) || null;
  }

  function renderSummary() {
    const cmp = readComparison();
    if (!cmp) {
      out.rows.innerHTML = `<tr><td colspan="3" class="exv-td-note">${esc(t('sumNoData'))}</td></tr>`;
      out.verdict.textContent = '';
      return;
    }

    const nasa = cmp.nasaAnalogue || {};
    const player = cmp.player || {};

    const pMass = Number(player.massKg);
    const pCost = Number(player.costMusd);
    const pDays = Number(player.daysToArrival);

    function deltaLine(a, b, unit, betterWord, worseWord, digits) {
      const d = Number(a) - Number(b);
      if (!Number.isFinite(d)) return '';
      if (Math.abs(d) < 0.05) return `<u>${t('sumSame')}</u>`;
      const word = d < 0 ? betterWord : worseWord;
      return `<u>${fmtNum(Math.abs(d), digits)} ${unit} ${word}</u>`;
    }

    const rows = [];

    rows.push({
      label: t('sumMass'),
      labelEn: t('sumMassEn'),
      nasa: Number.isFinite(Number(nasa.massKg))
        ? `<b>${fmtNum(nasa.massKg, 0)}</b> <i>${t('sumUnitKg')}</i>`
        : '<b>?</b>',
      player: Number.isFinite(pMass)
        ? `<b>${fmtNum(pMass, 0)}</b> <i>${t('sumUnitKg')}</i>
           ${deltaLine(pMass, nasa.massKg, t('sumUnitKg'), t('sumBetter'), t('sumWorse'), 0)}`
        : '<b>?</b>',
    });

    rows.push({
      label: t('sumCost'),
      labelEn: t('sumCostEn'),
      nasa: Number.isFinite(Number(nasa.costMusd))
        ? `<b>${fmtNum(nasa.costMusd, 0)}</b> <i>${t('sumUnitMusd')}</i>`
        : '<b>?</b>',
      player: Number.isFinite(pCost)
        ? `<b>${fmtNum(pCost, 0)}</b> <i>${t('sumUnitMusd')}</i>
           ${Number.isFinite(Number(nasa.costMusd))
             ? deltaLine(pCost, nasa.costMusd, t('sumUnitMusd'), t('sumCheaper'), t('sumCostlier'), 0)
             : ''}`
        : '<b>?</b>',
    });

    rows.push({
      label: t('sumDays'),
      labelEn: t('sumDaysEn'),
      nasa: Number.isFinite(Number(nasa.daysToArrival))
        ? `<b>${fmtNum(nasa.daysToArrival, 1)}</b> <i>${t('sumUnitDays')}</i>`
        : '<b>?</b>',
      player: Number.isFinite(pDays)
        ? `<b>${fmtNum(pDays, 1)}</b> <i>${t('sumUnitDays')}</i>
           ${Number.isFinite(Number(nasa.daysToArrival))
             ? deltaLine(pDays, nasa.daysToArrival, t('sumUnitDays'), t('sumShorter'), t('sumLonger'), 1)
             : ''}`
        : '<b>?</b>',
    });

    rows.push({
      label: t('sumVerdict'),
      labelEn: t('sumVerdictEn'),
      nasa: '',
      player: '',
      isVerdict: true,
    });

    const isEn = getLang() === 'en';
    const verdictText = isEn ? (cmp.verdictEn || cmp.verdictVi || '') : (cmp.verdictVi || cmp.verdictEn || '');

    out.rows.innerHTML = rows
      .map((r) => {
        if (r.isVerdict) {
          return `
            <tr class="exv-tr is-verdict">
              <th scope="row"><b>${esc(r.label)}</b></th>
              <td colspan="2"><p class="exv-verdict-cell">${esc(clean(verdictText))}</p></td>
            </tr>
          `;
        }
        return `
          <tr class="exv-tr">
            <th scope="row"><b>${esc(r.label)}</b></th>
            <td class="exv-td-nasa" data-label="${esc(t('colReference'))}">${r.nasa}</td>
            <td class="exv-td-player" data-label="${esc(t('colDesign'))}">${r.player}</td>
          </tr>
        `;
      })
      .join('');

    out.verdict.textContent = '';
    out.verdict.hidden = true;
  }

  /* ---------- nút ---------- */

  function onReplay() {
    if (typeof onDone === 'function') onDone({ replay: true });
  }

  function onFinish() {
    if (typeof onDone === 'function') onDone({ done: true });
  }

  /* Hạ cánh khi chưa cắm đèn hiệu: tàu đáp mù nên hỏng. Hiện cảnh báo
     trước khi bấm và bắt buộc qua bước xác nhận trước khi thực thi. */
  function openLandConfirm() {
    if (beaconDone || edlStarted || failed) return;
    if (!out.landConfirm) {
      executeBlindLanding();
      return;
    }
    out.landConfirm.hidden = false;
    if (btnLandNow) {
      btnLandNow.disabled = true;
      btnLandNow.setAttribute('aria-expanded', 'true');
    }
    if (btnLandCancel) {
      try { btnLandCancel.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }

  function closeLandConfirm() {
    if (out.landConfirm) out.landConfirm.hidden = true;
    if (btnLandNow && !beaconDone && !edlStarted && !failed) {
      btnLandNow.disabled = false;
      btnLandNow.setAttribute('aria-expanded', 'false');
    }
    if (btnBeacon && !beaconDone) {
      try { btnBeacon.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }

  function executeBlindLanding() {
    if (beaconDone || edlStarted || failed) return;
    if (out.landConfirm) out.landConfirm.hidden = true;
    if (btnLandNow) {
      btnLandNow.disabled = true;
      btnLandNow.setAttribute('aria-expanded', 'false');
    }
    btnBeacon.disabled = true;
    out.ack.hidden = false;
    out.ack.textContent = t('landNoBeaconWarn');
    const ok = (() => {
      if (!engine || typeof engine.requestLanding !== 'function') return false;
      try {
        const res = engine.requestLanding();
        if (res && res.ok === false && !res.failed) return false;
        return true;
      } catch {
        return false;
      }
    })();
    if (!ok) {
      const id = setTimeout(() => { if (!destroyed && !failed) enterEdl(); }, motionOn ? 900 : 120);
      stageTimers.push(() => clearTimeout(id));
    }
  }

  function onSpeed1Click() { setCruiseSpeed(1); }
  function onSpeed5Click() { setCruiseSpeed(5); }

  if (btnSpeed1) btnSpeed1.addEventListener('click', onSpeed1Click);
  if (btnSpeed5) btnSpeed5.addEventListener('click', onSpeed5Click);
  if (btnTogglePlay) btnTogglePlay.addEventListener('click', toggleCruisePause);
  btnBeacon.addEventListener('click', onBeacon);
  if (btnLandNow) btnLandNow.addEventListener('click', openLandConfirm);
  if (btnLandCancel) btnLandCancel.addEventListener('click', closeLandConfirm);
  if (btnLandConfirm) btnLandConfirm.addEventListener('click', executeBlindLanding);
  if (qteBtn) qteBtn.addEventListener('click', onQteBtnClick);
  document.addEventListener('keydown', onEdlKeyDown);
  btnReplay.addEventListener('click', onReplay);
  btnFinish.addEventListener('click', onFinish);

  function applyLang() {
    const setText = (sel, val) => {
      const el = root.querySelector(sel);
      if (el) el.textContent = val;
    };
    root.setAttribute('aria-label', t('title'));
    setText('.exv-tag-step', t('tag'));
    setText('.exv-title-vi', t('title'));
    const chips = [
      ['cruise', 'phaseCruise'],
      ['command', 'phaseCommand'],
      ['edl', 'phaseEdl'],
      ['summary', 'phaseSummary'],
    ];
    for (const [k, strKey] of chips) {
      const sp = root.querySelector(`.exv-chip[data-chip="${k}"] span`);
      if (sp) sp.textContent = t(strKey);
    }

    setText('[data-lbl="dayLabel"]', t('dayLabel'));
    setText('[data-lbl="ofDays"]', t('ofDays'));
    setText('[data-lbl="distanceLabel"]', t('distanceLabel'));
    setText('[data-lbl="delayLabel"]', t('delayLabel'));
    setText('[data-lbl="minutes"]', t('minutes'));
    if (out.etaLine) {
      const progress = clamp((lastFrame.day || 0) / TRANSFER_DAYS, 0, 1);
      const pctStr = String(Math.round(progress * 100));
      const etaStr = fmtNum(Math.max(0, TRANSFER_DAYS - (lastFrame.day || 0)), 1);
      out.etaLine.innerHTML = `<span data-out="pct">${pctStr}</span>% · ${esc(t('etaLabel'))} <b data-out="eta">${etaStr}</b> ${esc(t('ofDays'))}`;
      out.pct = out.etaLine.querySelector('[data-out="pct"]');
      out.eta = out.etaLine.querySelector('[data-out="eta"]');
    }
    if (speedCtrl) speedCtrl.setAttribute('aria-label', t('speedCtrlLabel'));
    if (out.speedCtrlLabel) out.speedCtrlLabel.textContent = t('speedCtrlLabel');
    if (btnSpeed5) btnSpeed5.title = t('speedUp');
    syncSpeedUi();
    renderChatter(false);
    if (cohesionBar) cohesionBar.setLang();
    if (viz && typeof viz.setLang === 'function') viz.setLang(getLang() === 'en' ? 'en' : 'vi');
    if (!fallbackNote.hidden) {
      fallbackNote.textContent = getLang() === 'en'
        ? 'Full trajectory map could not load; using simplified view.'
        : 'Bản đồ quỹ đạo đầy đủ chưa nạp được, đang dùng bản vẽ rút gọn.';
    }

    setText('[data-lbl="cmdTitle"]', t('cmdTitle'));
    setText('[data-lbl="cmdBody"]', t('cmdBody'));
    const waveSvg = root.querySelector('.exv-wave');
    if (waveSvg) waveSvg.setAttribute('aria-label', t('cmdTitle'));
    const planetNames = root.querySelectorAll('.exv-planet-name');
    if (planetNames[0]) planetNames[0].textContent = t('earthName');
    if (planetNames[1]) planetNames[1].textContent = t('marsName');
    if (commandShown) {
      const delay = Number(lastFrame.delayMinutes);
      const mins = Number.isFinite(delay) && delay > 0
        ? fmtNum(delay, 1)
        : fmtNum(delayMinutesFromKm(lastFrame.distanceKm || 0), 1);
      out.cmdNote.textContent = fill(t('cmdNote'), { min: mins });
    }
    setText('[data-act="beacon"] span', t('cmdButton'));
    setText('[data-act="land-now"] span', t('landNow'));
    if (out.landRisk) out.landRisk.textContent = t('landRiskSub');
    if (out.landConfirmMsg) out.landConfirmMsg.textContent = t('landConfirmMsg');
    if (btnLandCancel) btnLandCancel.textContent = t('landCancel');
    if (btnLandConfirm) btnLandConfirm.textContent = t('landConfirmBtn');
    if (out.ack && !out.ack.hidden) {
      out.ack.textContent = beaconDone ? t('cmdAck') : t('landNoBeaconWarn');
    }

    setText('.exv-edl-title span', t('edlTitle'));
    setText('.exv-edl-title u', t('edlNasa'));
    setText('.exv-edl-sub', t('edlSub'));
    setText('.exv-hud-speed .exv-hud-k', t('speedLabel'));
    setText('.exv-hud-speed i', t('kmh'));
    setText('.exv-hud-alt .exv-hud-k', t('altLabel'));
    setText('.exv-hud-alt i', t('meter'));
    [1, 2, 3].forEach((k) => {
      const stEl = root.querySelector(`.exv-stage[data-stage="${k}"]`);
      if (!stEl) return;
      const b = stEl.querySelector('.exv-stage-text b');
      const p = stEl.querySelector('.exv-stage-text p');
      if (b) b.textContent = t('stage' + k);
      if (p) p.textContent = t('stage' + k + 'Note');
      const stateEl = stEl.querySelector('.exv-stage-state');
      if (stateEl) {
        if (stEl.dataset.synced === '1') stateEl.textContent = t('stageSynced');
        else if (stEl.classList.contains('is-done')) stateEl.textContent = t('done');
        else if (stEl.classList.contains('is-running')) stateEl.textContent = t('running');
        else stateEl.textContent = t('waiting');
      }
    });
    if (qteLabelEl && qteState.stageKey > 0) {
      qteLabelEl.textContent = qtePromptText(qteState.stageKey);
    }
    if (qteBadgeEl && !qteBadgeEl.hidden) {
      qteBadgeEl.textContent = qteState.perfect ? t('qtePerfect') : t('qteAuto');
    }

    setText('.exv-sum-badge', t('landed'));
    setText('.exv-sum-title span', t('sumTitle'));
    const ths = root.querySelectorAll('.exv-table thead th span');
    if (ths[0]) ths[0].textContent = t('sumReference');
    if (ths[1]) ths[1].textContent = t('sumNasa');
    if (ths[2]) ths[2].textContent = t('sumPlayer');
    setText('.exv-sum-note', t('sumDisclaimer'));
    setText('[data-act="replay"] span', t('replay'));
    setText('[data-act="finish"] span', t('finish'));
    paintStrip(lastFrame);
    if (phase === 'edl') paintEdlNumbers();
    if (phase === 'summary') renderSummary();
  }

  const offLang = onLangChange(applyLang);

  /* ---------- co giãn khung vẽ EDL ---------- */

  let edlRo = null;
  let edlRoRaf = 0;
  try {
    edlRo = new ResizeObserver(() => {
      if (edlRoRaf) cancelAnimationFrame(edlRoRaf);
      edlRoRaf = requestAnimationFrame(() => {
        edlRoRaf = 0;
        if (destroyed || edlScene) return;
        if (phaseEls.edl.hidden) return;
        sizeEdlCanvas();
      });
    });
    edlRo.observe(edlStageWrap);
  } catch {
    edlRo = null;
  }

  /* ---------- khởi động ---------- */

  const engineUnsubs = [];
  if (engine && typeof engine.subscribe === 'function') {
    try {
      const u = engine.subscribe('mission:landed', () => {
        if (destroyed || edlDone || failed) return;
        /* Engine báo hạ cánh xong trước khi hoạt ảnh chạy hết: đợi
           hoạt ảnh, đừng nhảy cóc qua màn tổng kết. */
        if (!edlStarted) enterEdl();
      });
      if (typeof u === 'function') engineUnsubs.push(u);
      const uFail = engine.subscribe('mission:failed', () => {
        if (destroyed) return;
        failed = true;
        closeActiveCouncil();
        stopCruise();
        syncSpeedUi();
      });
      if (typeof uFail === 'function') engineUnsubs.push(uFail);
    } catch {
      /* engine không có subscribe thì thôi */
    }
  }

  paintStrip({ day: 0, distanceKm: 0, delayMinutes: 0 });
  startChatterTicker();
  setPhase('cruise');
  startCruise();

  return {
    root,
    get phase() {
      return phase;
    },
    get negotiation() {
      return crewSession;
    },
    /* Dùng cho test và cho app cần nhảy cóc qua bước bay. */
    skipToCommand() {
      if (!commandShown && !failed) enterCommand();
    },
    skipToEdl() {
      if (failed) return;
      if (!commandShown) enterCommand();
      beaconDone = true;
      enterEdl();
    },
    destroy() {
      emitEdlBlackout(false);
      destroyed = true;
      closeActiveCouncil();
      if (chatterTimer) {
        clearInterval(chatterTimer);
        chatterTimer = 0;
      }
      if (typeof offLang === 'function') offLang();
      if (cohesionBar && typeof cohesionBar.destroy === 'function') cohesionBar.destroy();
      if (edlRaf) cancelAnimationFrame(edlRaf);
      if (edlRoRaf) cancelAnimationFrame(edlRoRaf);
      if (waveRaf) cancelAnimationFrame(waveRaf);
      stageTimers.forEach((fn) => { try { fn(); } catch { /* bỏ qua */ } });
      stageTimers = [];
      engineUnsubs.forEach((u) => { try { u(); } catch { /* bỏ qua */ } });
      if (edlRo) edlRo.disconnect();
      if (edlScene && typeof edlScene.destroy === 'function') edlScene.destroy();
      if (viz && typeof viz.destroy === 'function') viz.destroy();
      if (vizFallback && typeof vizFallback.destroy === 'function') vizFallback.destroy();
      if (btnSpeed1) btnSpeed1.removeEventListener('click', onSpeed1Click);
      if (btnSpeed5) btnSpeed5.removeEventListener('click', onSpeed5Click);
      if (btnTogglePlay) btnTogglePlay.removeEventListener('click', toggleCruisePause);
      btnBeacon.removeEventListener('click', onBeacon);
      if (btnLandNow) btnLandNow.removeEventListener('click', openLandConfirm);
      if (btnLandCancel) btnLandCancel.removeEventListener('click', closeLandConfirm);
      if (btnLandConfirm) btnLandConfirm.removeEventListener('click', executeBlindLanding);
      if (qteBtn) qteBtn.removeEventListener('click', onQteBtnClick);
      document.removeEventListener('keydown', onEdlKeyDown);
      btnReplay.removeEventListener('click', onReplay);
      btnFinish.removeEventListener('click', onFinish);
      root.remove();
    },
  };
}

export default mountExecution;
