/* Màn bàn chế tạo: ghép vật phẩm thành thứ dùng được.
   Bốn công thức lấy thẳng từ RECIPES của hab-stats.js để chỉ có một
   nguồn sự thật. Mỗi thẻ hiện rõ tốn gì, được gì, và rủi ro nếu có. */

import { t } from './i18n.js';
import { ITEMS, RECIPES } from './hab-stats.js';
import { playOneShotSfx } from './audio-sfx.js';

const BASE_URL = new URL('.', import.meta.url).href;

const ICONS = {
  patch_seal:   'assets/art/icon-tape.webp',
  make_water:   'assets/art/icon-hydrazine.webp',
  water_filter: 'assets/art/icon-filter.webp',
  power_cell:   'assets/art/icon-solar.webp',
};

const ITEM_ICONS = {
  tape: 'assets/art/icon-tape.webp',
  electronics: 'assets/art/icon-electronics.webp',
  hydrazine: 'assets/art/icon-hydrazine.webp',
  water_bottle: 'assets/art/icon-water-recycled.webp',
  ration: 'assets/art/icon-ration-nasa.webp',
  potato_seed: 'assets/art/icon-seed.webp',
  media: 'assets/art/icon-media.webp',
};

function costLine(cost) {
  return Object.entries(cost)
    .map(([id, n]) => {
      const name = t('base.item.' + id);
      const label = name.startsWith('base.item.') ? id : name;
      return `${n} × ${label}`;
    })
    .join(', ');
}

function givesLine(recipe) {
  if (recipe.gives) {
    return Object.entries(recipe.gives)
      .map(([id, n]) => {
        const name = t('base.item.' + id);
        const label = name.startsWith('base.item.') ? id : name;
        return `+${n} ${label}`;
      })
      .join(', ');
  }
  if (recipe.effect) {
    const parts = [];
    for (const [k, v] of Object.entries(recipe.effect)) {
      const nm = t('hud.' + k);
      parts.push(`${nm.startsWith('hud.') ? k : nm} +${v}`);
    }
    return parts.join(', ');
  }
  if (recipe.upgrade) {
    const nm = t('base.craft.upg.' + recipe.upgrade);
    return nm.startsWith('base.craft.upg.') ? recipe.upgrade : nm;
  }
  return '';
}

export function openCraft({ container, stats, onClose, onDone } = {}) {
  const root = document.createElement('div');
  root.className = 'craft-screen';
  root.innerHTML = `
    <div class="craft-panel" role="dialog" aria-modal="true" aria-label="${t('base.craft.title')}">
      <header class="craft-head craft-head-hero">
        <img class="craft-hero-img" src="${BASE_URL}assets/art/bg-workbench.webp" alt="" decoding="async">
        <div class="craft-hero-scrim" aria-hidden="true"></div>
        <div class="craft-hero-copy">
          <h2 class="craft-title">${t('base.craft.title')}</h2>
          <p class="craft-sub">${t('base.craft.sub')}</p>
        </div>
        <button type="button" class="craft-close" aria-label="${t('base.close')}">×</button>
      </header>
      <div class="craft-list" role="list"></div>
      <p class="craft-foot"></p>
    </div>`;
  container.appendChild(root);

  const list = root.querySelector('.craft-list');
  const foot = root.querySelector('.craft-foot');

  function render() {
    const inv = stats.getInventory();
    const st = stats.get();
    list.innerHTML = '';

    for (const [id, r] of Object.entries(RECIPES)) {
      const owned = !!(r.upgrade && st[r.upgrade]);
      const afford = !owned && Object.entries(r.cost).every(([k, n]) => (inv[k] || 0) >= n);

      const card = document.createElement('article');
      card.className = 'craft-card' + (owned ? ' is-owned' : (!afford ? ' is-short' : ''));
      card.setAttribute('role', 'listitem');

      const img = ICONS[id]
        ? `<div class="craft-art-wrap"><img class="craft-art" src="${BASE_URL}${ICONS[id]}" alt="" width="64" height="64" loading="lazy" decoding="async"></div>`
        : `<div class="craft-art-wrap"><span class="craft-art craft-art-fallback"></span></div>`;

      const risky = !owned && r.risk && st.sanity < r.risk.sanityBelow;
      const chipsHtml = Object.entries(r.cost).map(([k, n]) => {
        const have = inv[k] || 0;
        const ok = have >= n;
        const rawName = t('base.item.' + k);
        const label = rawName.startsWith('base.item.') ? k : rawName;
        const ico = ITEM_ICONS[k] ? `<img src="${BASE_URL}${ITEM_ICONS[k]}" alt="" width="16" height="16" decoding="async">` : '';
        return `<span class="craft-chip ${ok ? 'is-ok' : 'is-short'}">${ico}<span>${label}</span><b>${have}/${n}</b></span>`;
      }).join('');

      card.innerHTML = `
        ${img}
        <div class="craft-body">
          <h3 class="craft-name"></h3>
          <div class="craft-cost-row"><span class="craft-cost-lbl"></span><div class="craft-chips">${chipsHtml}</div></div>
          <p class="craft-gives"></p>
          ${risky ? `<p class="craft-risk"></p>` : ''}
        </div>
        <button type="button" class="craft-go"></button>`;

      card.querySelector('.craft-name').textContent = t('base.craft.' + id) || r[r ? 'vi' : 'vi'] || id;
      card.querySelector('.craft-cost-lbl').textContent = t('base.craft.cost');
      card.querySelector('.craft-gives').textContent = t('base.craft.gives') + ' ' + givesLine(r);
      if (risky) {
        card.querySelector('.craft-risk').textContent =
          t('base.craft.risk').replace('{n}', String(Math.round(r.risk.chance * 100)));
      }

      const btn = card.querySelector('.craft-go');
      btn.textContent = owned
        ? t('base.craft.owned')
        : (afford ? t('base.craft.do') : t('base.craft.short'));
      btn.disabled = !afford || owned;
      btn.addEventListener('click', () => {
        const res = stats.craft(id);
        stats.save();
        if (res.ok) {
          if (res.risk && res.risk.triggered) {
            playOneShotSfx('warning-chime', { overlay: true });
            foot.textContent = t('base.craft.riskTriggered');
            foot.style.color = 'var(--fail)';
          } else {
            playOneShotSfx('switch-flip', { overlay: true });
            foot.textContent = t('base.craft.done');
            foot.style.color = '';
          }
          if (typeof onDone === 'function') onDone(res);
        } else {
          foot.textContent = res.alreadyOwned ? t('base.craft.owned') : (res.message || t('base.craft.fail'));
          foot.style.color = 'var(--warn)';
        }
        render();
      });

      list.appendChild(card);
    }
  }

  function destroy() {
    root.remove();
    document.removeEventListener('keydown', onKey);
  }

  root.querySelector('.craft-close').addEventListener('click', () => {
    destroy();
    if (typeof onClose === 'function') onClose();
  });

  const onKey = (e) => {
    if (e.key === 'Escape') {
      destroy();
      if (typeof onClose === 'function') onClose();
    }
  };
  document.addEventListener('keydown', onKey);

  render();
  return { destroy };
}
