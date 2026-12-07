/**
 * Top command bar dropdown menus, symbol popover triggers, multi-theme UI
 * palette selector, collapsible sheet strip toggle, and drafting ruler toggle.
 *
 * Uses a portal (#floatingMenuLayer) so open menus/popovers are never clipped
 * by ancestor overflow containers or hidden behind adjacent panels.
 */

import { state } from '../core/state.js';
import { renderRulers } from '../stage/rulers.js';

export const UI_THEMES = Object.freeze([
  { id: 'solar', label: 'Solar Parchment', tone: 'LIGHT', mat: '#E7E2D7', accent: '#C9931E', header: '#131716' },
  { id: 'eclipse', label: 'Eclipse Obsidian', tone: 'DARK', mat: '#0D100F', accent: '#DFA72A', header: '#0A0D0C' },
  { id: 'bauhaus', label: 'Bauhaus Primary', tone: 'LIGHT', mat: '#E5DEC9', accent: '#B82E26', header: '#141414' },
  { id: 'blueprint', label: 'Prussian Blueprint', tone: 'LIGHT', mat: '#D5E2EE', accent: '#164C78', header: '#112B44' },
  { id: 'terracotta', label: 'Terracotta Atelier', tone: 'LIGHT', mat: '#E9DDD3', accent: '#B5352A', header: '#261411' },
  { id: 'botanical', label: 'Malachite Botanical', tone: 'LIGHT', mat: '#DCE5DF', accent: '#12705A', header: '#10241D' },
  { id: 'nordic', label: 'Nordic Chalk', tone: 'LIGHT', mat: '#DFE3E8', accent: '#1C4E75', header: '#171D26' },
  { id: 'cobalt', label: 'Midnight Cobalt', tone: 'DARK', mat: '#0D131F', accent: '#347BB0', header: '#090E17' },
  { id: 'bw1920s', label: '1920s Silver Screen', tone: 'B&W', mat: '#D6D6D6', accent: '#141414', header: '#0A0A0A' },
]);

const dockedHome = new Map();

function getPortal() {
  let portal = document.getElementById('floatingMenuLayer');
  if (!portal) {
    portal = document.createElement('div');
    portal.id = 'floatingMenuLayer';
    document.body.appendChild(portal);
  }
  return portal;
}

function dockPanel(panel) {
  if (!panel) return;
  panel.classList.add('hidden');
  panel.style.left = '';
  panel.style.right = '';
  panel.style.top = '';
  panel.style.bottom = '';
  const home = dockedHome.get(panel.id);
  if (home && home.parent && panel.parentElement !== home.parent) {
    home.parent.insertBefore(panel, home.nextSibling);
  }
}

function openPanelAtTrigger(panel, triggerEl, align = 'left') {
  if (!panel || !triggerEl) return;
  if (!dockedHome.has(panel.id)) {
    dockedHome.set(panel.id, {
      parent: panel.parentElement,
      nextSibling: panel.nextElementSibling,
    });
  }
  const portal = getPortal();
  portal.appendChild(panel);
  panel.classList.remove('hidden');

  const trigRect = triggerEl.getBoundingClientRect();
  const margin = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  panel.style.left = '0px';
  panel.style.top = '0px';
  const panelRect = panel.getBoundingClientRect();
  const pw = panelRect.width || 220;
  const ph = panelRect.height || 180;

  let left = align === 'right' ? trigRect.right - pw : trigRect.left;
  left = Math.max(margin, Math.min(vw - pw - margin, left));

  let top = trigRect.bottom + 6;
  if (top + ph > vh - margin) {
    const above = trigRect.top - ph - 6;
    top = above >= margin ? above : Math.max(margin, vh - ph - margin);
  }

  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
}

export function closeAllMenus() {
  document.querySelectorAll('.menu-panel').forEach((p) => dockPanel(p));
  document.querySelectorAll('.menu-trigger').forEach((b) => b.classList.remove('open'));
}

export function closeAllPopovers() {
  document.querySelectorAll('.sym-popover').forEach((p) => dockPanel(p));
}

export function toggleSheetStrip() {
  const sheetStrip = document.getElementById('sheetStrip');
  if (!sheetStrip) return;
  const hid = sheetStrip.classList.toggle('hidden');
  const check = document.getElementById('vSheetsCheck');
  if (check) check.textContent = hid ? '' : '✓';
  setTimeout(renderRulers, 30);
}

/**
 * Apply one of the registered UI color themes and update active state indicators.
 * @param {string} themeId
 */
export function applyUiTheme(themeId) {
  const def = UI_THEMES.find((t) => t.id === themeId) || UI_THEMES[0];
  document.documentElement.setAttribute('data-theme', def.id);
  try {
    localStorage.setItem('mathsnap_ui_theme', def.id);
  } catch {
    // ignore storage errors
  }

  const labelEl = document.getElementById('activeThemeLabel');
  const swatchEl = document.getElementById('activeThemeSwatch');
  if (labelEl) labelEl.textContent = def.id === 'bw1920s' ? '1920s B&W' : def.label.split(' ')[0].toUpperCase();
  if (swatchEl) swatchEl.style.backgroundColor = def.accent;

  document.querySelectorAll('[data-uitheme]').forEach((btn) => {
    const active = btn.dataset.uitheme === def.id;
    btn.classList.toggle('is-active', active);
    const mark = btn.querySelector('.theme-check-mark');
    if (mark) mark.textContent = active ? '✓' : '';
  });

  renderRulers();
}

/**
 * Initialize menus, popovers, UI theme palette, sheet strip toggle, and ruler toggle.
 */
export function initMenusAndTheme() {
  getPortal();

  document.querySelectorAll('.menu-trigger').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = document.getElementById(btn.dataset.menu);
      if (!target) return;
      const wasOpen = !target.classList.contains('hidden');
      closeAllMenus();
      closeAllPopovers();
      if (!wasOpen) {
        openPanelAtTrigger(target, btn, btn.dataset.align || 'left');
        btn.classList.add('open');
      }
    })
  );

  document.querySelectorAll('.sym-trigger').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = document.getElementById(btn.dataset.sympop);
      if (!target) return;
      const wasOpen = !target.classList.contains('hidden');
      closeAllMenus();
      closeAllPopovers();
      if (!wasOpen) {
        const align = btn.dataset.sympop === 'popTrigLogs' || btn.dataset.sympop === 'popGreekLogic' || btn.dataset.sympop === 'popGraphVecCalc' ? 'right' : 'left';
        openPanelAtTrigger(target, btn, align);
      }
    })
  );

  document.querySelectorAll('.sym-popover').forEach((pop) => pop.addEventListener('click', (e) => e.stopPropagation()));
  document.querySelectorAll('.menu-panel').forEach((pan) => pan.addEventListener('click', (e) => e.stopPropagation()));

  window.addEventListener('click', () => {
    closeAllMenus();
    closeAllPopovers();
  });

  window.addEventListener('resize', () => {
    closeAllMenus();
    closeAllPopovers();
  });

  let savedTheme = 'solar';
  try {
    savedTheme = localStorage.getItem('mathsnap_ui_theme') || 'solar';
  } catch {
    savedTheme = 'solar';
  }
  applyUiTheme(savedTheme);

  document.querySelectorAll('[data-uitheme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyUiTheme(btn.dataset.uitheme);
    });
  });

  document.getElementById('mToggleSheets')?.addEventListener('click', toggleSheetStrip);
  document.getElementById('btnTopSheets')?.addEventListener('click', toggleSheetStrip);
  document.getElementById('btnCloseSheets')?.addEventListener('click', toggleSheetStrip);

  document.getElementById('mToggleRulers')?.addEventListener('click', () => {
    state.showRulers = !state.showRulers;
    document.getElementById('rulerTopBar')?.classList.toggle('hidden', !state.showRulers);
    document.getElementById('rulerLeftBar')?.classList.toggle('hidden', !state.showRulers);
    const check = document.getElementById('vRulersCheck');
    if (check) check.textContent = state.showRulers ? '✓' : '';
    if (state.showRulers) renderRulers();
  });
}
