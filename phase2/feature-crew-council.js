/* ============================================================
   phase2/feature-crew-council.js
   In-flight Crew Council decision overlay and Step 4 crew cohesion
   HUD bar for Phase 2 execution.

   Imports negotiation rules from ../negotiation.js, bilingual state
   from ../i18n.js, event data from ../data/events/role_negotiations.json,
   and crew portraits from ../assets/art/crew/*.webp.
   ============================================================ */

import { getLang, onLangChange } from '../i18n.js';
import {
  ROLES,
  THRESHOLDS,
  createNegotiation,
  pickNextEvent,
  applyChoice,
  getCohesionStatus,
  describeEffects,
} from '../negotiation.js';

const CSS_URL = new URL('css-crew-council.css', import.meta.url).href;
const EVENTS_URL = new URL('../data/events/role_negotiations.json', import.meta.url).href;

const CREW_PORTRAITS = {
  commander: new URL('../assets/art/crew/crew-commander.webp', import.meta.url).href,
  engineer: new URL('../assets/art/crew/crew-engineer.webp', import.meta.url).href,
  comms: new URL('../assets/art/crew/crew-comms.webp', import.meta.url).href,
};

const ROLE_NAMES = {
  commander: { vi: 'Chỉ huy', en: 'Commander' },
  engineer: { vi: 'Kỹ thuật', en: 'Engineer' },
  comms: { vi: 'Liên lạc', en: 'Comms' },
};

const PHASE_NAMES = {
  cruise: { vi: 'Hành trình', en: 'Cruise' },
  approach: { vi: 'Tiếp cận', en: 'Approach' },
  descent: { vi: 'Hạ cánh', en: 'Descent' },
  surface: { vi: 'Mặt đất', en: 'Surface' },
};

const TEXT = {
  vi: {
    councilTag: 'Hội ý phi hành đoàn',
    cohesion: 'Đồng thuận',
    favors: 'Ủng hộ:',
    prompt: 'Chọn một phương án · Phím 1 / 2 / 3',
    escHint: 'Cần ra quyết định để tiếp tục hành trình (Esc không bỏ qua được).',
    continueBtn: 'Tiếp tục',
    reactionTitle: 'Phản ứng của phi hành đoàn',
    vetoWho: '{role} phản đối · tin cậy còn {trust}',
    noVeto: 'Không ai phản đối công khai. Cả ba cùng ký vào nhật ký.',
    mutinyWarn: 'Đồng thuận đã sụp đổ dưới ngưỡng an toàn. Phi hành đoàn ngừng hợp tác.',
    crewAria: 'Trạng thái đồng thuận và niềm tin phi hành đoàn',
    optionsAria: 'Các phương án xử lý',
    trustLabel: 'tin cậy',
  },
  en: {
    councilTag: 'Crew council',
    cohesion: 'Cohesion',
    favors: 'Favors:',
    prompt: 'Choose one option · Keys 1 / 2 / 3',
    escHint: 'A crew call is required to continue (Esc cannot skip).',
    continueBtn: 'Continue',
    reactionTitle: 'Crew reaction',
    vetoWho: '{role} objects · trust now {trust}',
    noVeto: 'Nobody objected out loud. All three signed the log.',
    mutinyWarn: 'Cohesion collapsed below the safety threshold. The crew refuses to continue.',
    crewAria: 'Crew cohesion and trust levels',
    optionsAria: 'Decision options',
    trustLabel: 'trust',
  },
};

const REACTION_AUTO_MS = 2500;

let cssInjected = false;
let eventsPromise = null;

export function ensureCrewCouncilCss() {
  if (cssInjected || typeof document === 'undefined') return;
  if (document.querySelector('link[data-feature-css="crew-council"]')) {
    cssInjected = true;
    return;
  }
  cssInjected = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = CSS_URL;
  link.dataset.featureCss = 'crew-council';
  document.head.appendChild(link);
}

function getLangCode() {
  return getLang() === 'en' ? 'en' : 'vi';
}

function txt(key, vars) {
  const lang = getLangCode();
  let s = (TEXT[lang] && TEXT[lang][key]) || TEXT.vi[key] || key;
  if (vars) {
    for (const k of Object.keys(vars)) {
      s = s.split('{' + k + '}').join(String(vars[k]));
    }
  }
  return s;
}

function cleanText(str) {
  return String(str == null ? '' : str).replace(/\s*[\u2013\u2014]\s*/g, ' - ');
}

function pickField(obj, base) {
  if (!obj) return '';
  const en = getLangCode() === 'en';
  const raw = (en ? obj[base + '_en'] : obj[base + '_vi']) || obj[base + '_vi'] || obj[base + '_en'] || '';
  return cleanText(raw);
}

function roleLabel(role, lang = getLangCode()) {
  const entry = ROLE_NAMES[role];
  if (!entry) return String(role || '');
  return lang === 'en' ? entry.en : entry.vi;
}

function phaseLabel(phase, lang = getLangCode()) {
  const entry = PHASE_NAMES[phase] || PHASE_NAMES.cruise;
  return lang === 'en' ? entry.en : entry.vi;
}

function trustStatus(val) {
  const v = Number(val) || 0;
  if (v >= THRESHOLDS.good) return 'good';
  if (v >= THRESHOLDS.strained) return 'strained';
  if (v >= THRESHOLDS.critical) return 'critical';
  return 'mutiny';
}

function isMotionOff() {
  try {
    if (document.documentElement.classList.contains('motion-off')) return true;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch {
    return false;
  }
  return false;
}

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function loadCrewEvents() {
  if (eventsPromise) return eventsPromise;
  eventsPromise = fetch(EVENTS_URL, { cache: 'no-cache' })
    .then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then((data) => {
      const list = Array.isArray(data) ? data : (data && data.events) || [];
      return list;
    })
    .catch((err) => {
      eventsPromise = null;
      throw err;
    });
  return eventsPromise;
}

export function createCrewSession({ events = [], startCohesion = 70, seed = null } = {}) {
  return createNegotiation({ events, startCohesion, seed });
}

export function pickCrewEvent(state, preferredPhases = ['cruise', 'approach']) {
  if (!state) return null;
  const order = Array.isArray(preferredPhases) ? preferredPhases : [preferredPhases];
  const tried = new Set();
  for (const p of order) {
    if (!p || tried.has(p)) continue;
    tried.add(p);
    const ev = pickNextEvent(state, p);
    if (ev) return ev;
  }
  for (const p of ['cruise', 'approach', 'descent', 'surface']) {
    if (tried.has(p)) continue;
    tried.add(p);
    const ev = pickNextEvent(state, p);
    if (ev) return ev;
  }
  return null;
}

export function isMutinyState(state) {
  if (!state) return false;
  if (state.mutiny) return true;
  const cs = getCohesionStatus(state);
  return !!(cs.mutiny || cs.value < THRESHOLDS.critical);
}

/* ---------- Compact Crew Cohesion HUD Bar ---------- */

export function mountCrewCohesionBar({ container, state } = {}) {
  if (!container) throw new Error('mountCrewCohesionBar requires container');
  ensureCrewCouncilCss();

  const root = document.createElement('div');
  root.className = 'cc-hud';
  root.setAttribute('role', 'region');
  root.dataset.status = 'good';

  root.innerHTML = `
    <div class="cc-hud-overall">
      <div class="cc-hud-overall-top">
        <span class="cc-hud-k"></span>
        <span class="cc-hud-val"><b data-cc="val">70</b><small>%</small></span>
        <span class="cc-hud-status" data-cc="status"></span>
      </div>
      <div class="cc-hud-track" aria-hidden="true">
        <span class="cc-hud-fill" data-cc="fill"></span>
        <span class="cc-hud-crit" data-cc="crit"></span>
      </div>
    </div>
    <div class="cc-hud-roles">
      ${ROLES.map((role) => `
        <div class="cc-role-pill" data-role="${role}" data-status="good">
          <img class="cc-role-avatar" src="${esc(CREW_PORTRAITS[role])}" alt="" width="32" height="32" decoding="async">
          <div class="cc-role-info">
            <div class="cc-role-row">
              <span class="cc-role-name"></span>
              <span class="cc-role-trust"><b>70</b></span>
            </div>
            <div class="cc-role-bar" aria-hidden="true">
              <span class="cc-role-bar-fill"></span>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  container.appendChild(root);

  const elK = root.querySelector('.cc-hud-k');
  const elVal = root.querySelector('[data-cc="val"]');
  const elStatus = root.querySelector('[data-cc="status"]');
  const elFill = root.querySelector('[data-cc="fill"]');
  const elCrit = root.querySelector('[data-cc="crit"]');
  elCrit.style.left = THRESHOLDS.critical + '%';

  let currentState = state || createNegotiation({ events: [], startCohesion: 70 });

  function render(nextState) {
    if (nextState) currentState = nextState;
    const lang = getLangCode();
    const cs = getCohesionStatus(currentState);
    const val = Math.round(cs.value);

    root.setAttribute('aria-label', txt('crewAria'));
    root.dataset.status = cs.status;
    elK.textContent = txt('cohesion');
    elVal.textContent = String(val);
    elStatus.textContent = lang === 'en' ? cs.label_en : cs.label_vi;
    elStatus.dataset.status = cs.status;
    elFill.style.width = val + '%';

    for (const role of ROLES) {
      const pill = root.querySelector(`.cc-role-pill[data-role="${role}"]`);
      if (!pill) continue;
      const roleData = currentState.roles && currentState.roles[role];
      const trust = roleData ? Math.round(roleData.trust) : val;
      const st = trustStatus(trust);
      const name = roleLabel(role, lang);
      pill.dataset.status = st;
      pill.querySelector('.cc-role-name').textContent = name;
      pill.querySelector('.cc-role-trust b').textContent = String(trust);
      pill.querySelector('.cc-role-bar-fill').style.width = Math.max(0, Math.min(100, trust)) + '%';
      pill.setAttribute('aria-label', `${name}: ${trust}`);
    }
  }

  render(currentState);

  return {
    root,
    update(nextState) {
      render(nextState);
    },
    setLang() {
      render(currentState);
    },
    destroy() {
      root.remove();
    },
  };
}

/* ---------- In-Flight Crew Council Decision Overlay ---------- */

function favoredRolesOf(opt) {
  if (!opt || !opt.favors) return [];
  const list = Array.isArray(opt.favors) ? opt.favors : [opt.favors];
  return list.filter((r) => ROLES.includes(r));
}

export function openCrewCouncil({
  container,
  event,
  cohesion = 70,
  state = null,
  onChoose,
  onChoiceApplied,
  autoResolveMs = REACTION_AUTO_MS,
} = {}) {
  if (!event) {
    return { root: null, close() {}, destroy() {} };
  }
  ensureCrewCouncilCss();

  const host = container || document.body;
  const prevFocus = typeof document !== 'undefined' ? document.activeElement : null;

  /* Reuse provided negotiation state, or build an isolated one from cohesion. */
  let negState = null;
  if (state && typeof state.cohesion === 'number' && state.roles) {
    negState = state;
  } else {
    const startVal = (cohesion && typeof cohesion.cohesion === 'number')
      ? cohesion.cohesion
      : (typeof cohesion === 'number' && Number.isFinite(cohesion) ? cohesion : 70);
    negState = createNegotiation({ events: [event], startCohesion: startVal });
    if (cohesion && typeof cohesion === 'object' && cohesion.roles) {
      for (const role of ROLES) {
        if (cohesion.roles[role] && typeof cohesion.roles[role].trust === 'number') {
          negState.roles[role].trust = cohesion.roles[role].trust;
        }
      }
    }
    negState.turn = 1;
  }
  negState.current = event;

  const titleId = 'cc-title-' + Math.random().toString(36).slice(2, 8);
  const overlay = document.createElement('div');
  overlay.className = 'cc-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', titleId);

  const backdrop = document.createElement('div');
  backdrop.className = 'cc-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  const card = document.createElement('article');
  card.className = 'cc-card';
  card.tabIndex = -1;

  card.innerHTML = `
    <header class="cc-head">
      <div class="cc-head-meta">
        <span class="cc-phase-pill" data-el="phase"></span>
        <span class="cc-cohesion-pill" data-el="cohesionPill">
          <span data-el="cohesionLabel"></span>
          <strong data-el="cohesionVal"></strong>
          <em data-el="cohesionStatus"></em>
        </span>
      </div>
      <h3 class="cc-title" id="${titleId}" data-el="title"></h3>
    </header>

    <div class="cc-body" data-el="body">
      <div class="cc-briefing">
        <p class="cc-situation" data-el="situation"></p>
        <p class="cc-stakes" data-el="stakes"></p>
      </div>

      <div class="cc-crew-strip" data-el="crewStrip"></div>

      <p class="cc-prompt" data-el="prompt"></p>

      <div class="cc-options" role="group" data-el="options"></div>

      <div class="cc-reaction" data-el="reaction" hidden aria-live="polite"></div>
    </div>

    <footer class="cc-foot">
      <span class="cc-foot-hint" data-el="hint"></span>
      <button type="button" class="cc-continue" data-el="continue" hidden>
        <span data-el="continueLabel"></span>
        <kbd class="cc-continue-key" aria-hidden="true">Enter</kbd>
        <span class="cc-continue-bar" data-el="continueBar" aria-hidden="true"></span>
      </button>
    </footer>
  `;

  overlay.append(backdrop, card);
  host.appendChild(overlay);

  const q = (sel) => card.querySelector(sel);
  const elPhase = q('[data-el="phase"]');
  const elCohesionPill = q('[data-el="cohesionPill"]');
  const elCohesionLabel = q('[data-el="cohesionLabel"]');
  const elCohesionVal = q('[data-el="cohesionVal"]');
  const elCohesionStatus = q('[data-el="cohesionStatus"]');
  const elTitle = q('[data-el="title"]');
  const elBody = q('[data-el="body"]');
  const elSituation = q('[data-el="situation"]');
  const elStakes = q('[data-el="stakes"]');
  const elCrewStrip = q('[data-el="crewStrip"]');
  const elPrompt = q('[data-el="prompt"]');
  const elOptions = q('[data-el="options"]');
  const elReaction = q('[data-el="reaction"]');
  const elHint = q('[data-el="hint"]');
  const btnContinue = q('[data-el="continue"]');
  const elContinueLabel = q('[data-el="continueLabel"]');
  const elContinueBar = q('[data-el="continueBar"]');

  let chosen = false;
  let closed = false;
  let lastResult = null;
  let lastOpt = null;
  let autoTimer = 0;

  function renderHeaderAndCrew() {
    const lang = getLangCode();
    const cs = getCohesionStatus(negState);
    card.dataset.status = cs.status;
    elCohesionPill.dataset.status = cs.status;
    elPhase.textContent = `${txt('councilTag')} · ${phaseLabel(event.phase, lang)}`;
    elCohesionLabel.textContent = txt('cohesion');
    elCohesionVal.textContent = Math.round(cs.value) + '%';
    elCohesionStatus.textContent = lang === 'en' ? cs.label_en : cs.label_vi;
    elTitle.textContent = pickField(event, 'title');
    elSituation.textContent = pickField(event, 'situation');
    elStakes.textContent = pickField(event, 'stakes');
    elPrompt.textContent = txt('prompt');
    elHint.textContent = txt('escHint');
    elContinueLabel.textContent = txt('continueBtn');
    elOptions.setAttribute('aria-label', txt('optionsAria'));

    elCrewStrip.setAttribute('aria-label', txt('crewAria'));
    elCrewStrip.innerHTML = '';
    for (const role of ROLES) {
      const r = negState.roles[role];
      const trust = r ? Math.round(r.trust) : Math.round(cs.value);
      const st = trustStatus(trust);
      const pill = document.createElement('div');
      pill.className = 'cc-role-pill';
      pill.dataset.role = role;
      pill.dataset.status = st;
      pill.innerHTML = `
        <img class="cc-role-avatar" src="${esc(CREW_PORTRAITS[role])}" alt="" width="32" height="32" decoding="async">
        <div class="cc-role-info">
          <div class="cc-role-row">
            <span class="cc-role-name">${esc(roleLabel(role, lang))}</span>
            <span class="cc-role-trust"><b>${trust}</b></span>
          </div>
          <div class="cc-role-bar" aria-hidden="true">
            <span class="cc-role-bar-fill" style="width:${Math.max(0, Math.min(100, trust))}%"></span>
          </div>
        </div>
      `;
      elCrewStrip.appendChild(pill);
    }
  }

  function renderOptions() {
    const lang = getLangCode();
    const opts = Array.isArray(event.options) ? event.options.slice(0, 3) : [];
    elOptions.innerHTML = '';

    opts.forEach((opt, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cc-opt';
      btn.dataset.optionId = opt.id;
      btn.dataset.index = String(i);
      if (chosen) {
        btn.disabled = true;
        if (lastOpt && lastOpt.id === opt.id) btn.classList.add('is-chosen');
      }

      const favored = favoredRolesOf(opt);
      const favorsHtml = favored.map((role) => `
        <span class="cc-opt-favors" data-role="${esc(role)}">
          <img class="cc-opt-portrait" src="${esc(CREW_PORTRAITS[role])}" alt="" width="24" height="24" decoding="async">
          <span>${esc(txt('favors'))} ${esc(roleLabel(role, lang))}</span>
        </span>
      `).join('');

      btn.innerHTML = `
        <span class="cc-opt-key" aria-hidden="true">[${i + 1}]</span>
        <div class="cc-opt-content">
          <div class="cc-opt-top">
            <span class="cc-opt-label">${esc(pickField(opt, 'label'))}</span>
            ${favorsHtml ? `<span class="cc-opt-favors-group">${favorsHtml}</span>` : ''}
          </div>
          <p class="cc-opt-risk">${esc(pickField(opt, 'risk'))}</p>
        </div>
      `;

      btn.addEventListener('click', () => selectOption(i));
      elOptions.appendChild(btn);
    });
  }

  function renderReaction() {
    if (!chosen || !lastResult || !lastOpt) return;
    const lang = getLangCode();
    const cs = getCohesionStatus(negState);
    const delta = Number(lastResult.cohesionDelta) || 0;
    const deltaSign = delta > 0 ? '+' : '';
    const deltaDir = delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'flat';

    elReaction.hidden = false;
    elReaction.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'cc-reaction-head';

    const deltaBadge = document.createElement('span');
    deltaBadge.className = 'cc-delta-badge';
    deltaBadge.dataset.dir = deltaDir;
    deltaBadge.textContent = `${txt('cohesion')} ${deltaSign}${delta}% (${Math.round(lastResult.cohesionBefore)} → ${Math.round(lastResult.cohesionAfter)})`;

    const statusBadge = document.createElement('span');
    statusBadge.className = 'cc-status-badge';
    statusBadge.dataset.status = cs.status;
    statusBadge.textContent = lang === 'en' ? cs.label_en : cs.label_vi;

    head.append(deltaBadge, statusBadge);
    elReaction.appendChild(head);

    const chips = document.createElement('div');
    chips.className = 'cc-effects';

    for (const e of describeEffects(lastOpt.effects, lang)) {
      if (!e.value || e.key === 'cohesion_pct') continue;
      const chip = document.createElement('span');
      const isNegativeEffect = e.key === 'radiation_mSv' ? e.value > 0 : e.value < 0;
      chip.className = 'cc-effect-chip ' + (isNegativeEffect ? 'is-neg' : 'is-pos');
      chip.textContent = `${e.sign}${e.value} ${e.unit} ${e.label}`.trim();
      chips.appendChild(chip);
    }

    if (lastResult.trustDeltas) {
      for (const role of ROLES) {
        const d = Number(lastResult.trustDeltas[role]) || 0;
        if (!d) continue;
        const chip = document.createElement('span');
        chip.className = 'cc-effect-chip ' + (d > 0 ? 'is-pos' : 'is-neg');
        chip.textContent = `${roleLabel(role, lang)} ${d > 0 ? '+' : ''}${d} ${txt('trustLabel')}`;
        chips.appendChild(chip);
      }
    }

    if (chips.children.length) elReaction.appendChild(chips);

    const vetoBox = document.createElement('div');
    vetoBox.className = 'cc-veto';
    if (lastResult.veto) {
      const v = lastResult.veto;
      const whoName = lang === 'en' ? v.name_en : v.name_vi;
      const line = cleanText(lang === 'en' ? v.line_en : v.line_vi);
      vetoBox.dataset.severity = v.severity || 'mid';
      vetoBox.innerHTML = `
        <img class="cc-veto-portrait" src="${esc(CREW_PORTRAITS[v.role] || CREW_PORTRAITS.commander)}" alt="" width="44" height="44" decoding="async">
        <div class="cc-veto-body">
          <span class="cc-veto-who">${esc(txt('vetoWho', { role: whoName, trust: Math.round(v.trust) }))}</span>
          <p class="cc-veto-line">${esc(line)}</p>
        </div>
      `;
    } else {
      vetoBox.dataset.severity = 'low';
      vetoBox.innerHTML = `
        <div class="cc-veto-body">
          <span class="cc-veto-who">${esc(txt('reactionTitle'))}</span>
          <p class="cc-veto-line">${esc(txt('noVeto'))}</p>
        </div>
      `;
    }
    elReaction.appendChild(vetoBox);

    if (isMutinyState(negState)) {
      const alert = document.createElement('p');
      alert.className = 'cc-mutiny-alert';
      alert.textContent = txt('mutinyWarn');
      elReaction.appendChild(alert);
    }

    btnContinue.hidden = false;
    elContinueBar.hidden = isMotionOff();
  }

  function selectOption(idx) {
    if (chosen || closed) return;
    const opts = Array.isArray(event.options) ? event.options.slice(0, 3) : [];
    const opt = opts[idx];
    if (!opt) return;

    chosen = true;
    lastOpt = opt;
    negState.current = event;
    lastResult = applyChoice(negState, opt.id);

    renderHeaderAndCrew();
    renderOptions();
    renderReaction();

    if (typeof onChoiceApplied === 'function') {
      try {
        onChoiceApplied({
          option: lastOpt,
          optionId: lastOpt.id,
          result: lastResult,
          state: negState,
          status: getCohesionStatus(negState),
          cohesion: negState.cohesion,
          mutiny: isMutinyState(negState),
        });
      } catch {
        /* ignore caller error */
      }
    }

    elBody.scrollTop = elBody.scrollHeight;
    try {
      btnContinue.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }

    const delayMs = Number.isFinite(autoResolveMs) && autoResolveMs >= 0 ? autoResolveMs : REACTION_AUTO_MS;
    autoTimer = setTimeout(() => {
      resolveCouncil();
    }, delayMs);
  }

  function cleanup() {
    if (closed) return;
    closed = true;
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = 0;
    }
    document.removeEventListener('keydown', onKeyDown, true);
    if (typeof unLang === 'function') unLang();
    overlay.remove();
    if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') {
      try {
        prevFocus.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    }
  }

  function resolveCouncil() {
    if (closed) return;
    cleanup();
    if (typeof onChoose === 'function') {
      onChoose({
        option: lastOpt,
        optionId: lastOpt ? lastOpt.id : null,
        result: lastResult,
        state: negState,
        status: getCohesionStatus(negState),
        cohesion: negState.cohesion,
        mutiny: isMutinyState(negState),
      });
    }
  }

  function onKeyDown(e) {
    if (closed) return;

    /* Esc MUST NOT skip or dismiss the Crew Council decision. */
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (e.key === 'Tab') {
      const focusables = Array.from(card.querySelectorAll('button:not([disabled]):not([hidden])'))
        .filter((el) => !el.hidden && el.offsetParent !== null);
      if (!focusables.length) {
        e.preventDefault();
        card.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === card)) {
        e.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
      return;
    }

    if (!chosen) {
      if ((e.key === '1' || e.key === '2' || e.key === '3') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const idx = Number(e.key) - 1;
        const buttons = elOptions.querySelectorAll('.cc-opt');
        if (buttons[idx] && !buttons[idx].disabled) {
          e.preventDefault();
          e.stopPropagation();
          selectOption(idx);
        }
      }
      return;
    }

    if (e.key === 'Enter' && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      resolveCouncil();
    }
  }

  btnContinue.addEventListener('click', resolveCouncil);
  document.addEventListener('keydown', onKeyDown, true);

  const unLang = onLangChange(() => {
    if (closed) return;
    renderHeaderAndCrew();
    renderOptions();
    if (chosen) renderReaction();
  });

  renderHeaderAndCrew();
  renderOptions();

  const firstOpt = elOptions.querySelector('.cc-opt');
  if (firstOpt) {
    try {
      firstOpt.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  } else {
    try {
      card.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }

  return {
    root: overlay,
    close: resolveCouncil,
    destroy: cleanup,
  };
}

export default {
  ensureCrewCouncilCss,
  loadCrewEvents,
  createCrewSession,
  pickCrewEvent,
  isMutinyState,
  mountCrewCohesionBar,
  openCrewCouncil,
};
