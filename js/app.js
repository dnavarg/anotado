/**
 * Orquestador Principal de Anotado (PWA)
 * Coordina el router, estado de configuración, menú de navegación y Service Worker.
 */

import { exportAllData, getAll, getById, importAllData, putRecord } from './core/db.js';
import { detectBrowserLanguage, getLanguage, setLanguage, t } from './core/i18n.js';
import { CURRENCIES, getDefaultCurrency, setDefaultCurrency } from './core/currency.js';
import { applyTheme, getNextQuickToggleMode, getSystemTheme, getThemeMode, initThemeListener, isDarkActive } from './core/theme.js';
import { closeModal, confirmModal, escapeHtml, initFormValidationSync, openModal, showToast } from './core/ui.js';
import { renderIcon } from './core/icons.js';
import { renderHome } from './modules/home.js';
import { checkDueReminders, renderReminders } from './modules/reminders.js';
import { renderNotes } from './modules/notes.js';
import { decodeSharePayloads, importShoppingLists, renderMarket } from './modules/market.js';
import { renderReports } from './modules/reports.js';

let currentRoute = 'home';
let currentParams = {};
let renderSeq = 0;
const supportsWebInstall = typeof Navigator !== 'undefined' && typeof Navigator.prototype.install === 'function';
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});

async function loadSettings() {
  const saved = await getById('settings', 'user_prefs');
  const lang = saved?.language || detectBrowserLanguage();
  const theme = saved?.themeMode || 'system';
  const currency = saved?.defaultCurrency || 'CLP';

  setLanguage(lang);
  setDefaultCurrency(currency);
  applyTheme(theme);
}

async function saveSettings(partial) {
  const existing = (await getById('settings', 'user_prefs')) || { id: 'user_prefs' };
  const updated = { ...existing, ...partial, id: 'user_prefs' };
  await putRecord('settings', updated);
}

function openSettingsModal() {
  const notifState = 'Notification' in window ? Notification.permission : 'denied';
  const lang = getLanguage();
  const curr = getDefaultCurrency();
  const theme = getThemeMode();

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const systemLabelKey = getSystemTheme() === 'dark' ? 'settings.themeSystemDark' : 'settings.themeSystemLight';
  const canInstall = !isStandalone && (supportsWebInstall || Boolean(deferredInstallPrompt));

  const html = `
    <div class="field">
      <label for="set-theme">${escapeHtml(t('settings.themeLabel'))}</label>
      <select id="set-theme" class="select">
        <option value="system" ${theme === 'system' ? 'selected' : ''}>💻 ${escapeHtml(t(systemLabelKey))}</option>
        <option value="light" ${theme === 'light' ? 'selected' : ''}>☀️ ${escapeHtml(t('settings.themeLight'))}</option>
        <option value="dark" ${theme === 'dark' ? 'selected' : ''}>🌙 ${escapeHtml(t('settings.themeDark'))}</option>
      </select>
    </div>

    <div class="grid-2">
      <div class="field">
        <label for="set-lang">${escapeHtml(t('settings.languageLabel'))}</label>
        <select id="set-lang" class="select">
          <option value="es" ${lang === 'es' ? 'selected' : ''}>Español</option>
          <option value="en" ${lang === 'en' ? 'selected' : ''}>English</option>
        </select>
      </div>

      <div class="field">
        <label for="set-curr">${escapeHtml(t('settings.currencyLabel'))}</label>
        <select id="set-curr" class="select">
          ${Object.values(CURRENCIES).map((c) => `
            <option value="${c.code}" ${c.code === curr ? 'selected' : ''}>${c.code} (${c.symbol})</option>
          `).join('')}
        </select>
      </div>
    </div>

    <div class="field">
      <label>${escapeHtml(t('settings.notificationsLabel'))}</label>
      ${notifState === 'granted' ? `
        <div class="badge badge-green" style="padding: 10px 14px; font-size: 0.85rem;">
          ✓ ${escapeHtml(t('settings.notificationsGranted'))}
        </div>
      ` : `
        <button type="button" id="btn-req-notif" class="btn btn-blue">
          🔔 ${escapeHtml(t('settings.notificationsBtn'))}
        </button>
      `}
    </div>

    <div class="field">
      <label>${escapeHtml(t('settings.backupLabel'))}</label>
      <p style="margin: 0 0 8px; font-size: 0.82rem; color: var(--text-muted);">
        ${escapeHtml(t('settings.backupHint'))}
      </p>
      <div class="grid-2">
        <button type="button" id="btn-export-backup" class="btn btn-sm btn-ghost">
          ${renderIcon('export', 'sm')} <span>${escapeHtml(t('settings.exportBackup'))}</span>
        </button>
        <button type="button" id="btn-import-backup" class="btn btn-sm btn-ghost">
          ${renderIcon('import', 'sm')} <span>${escapeHtml(t('settings.importBackup'))}</span>
        </button>
        <input id="input-import-file" type="file" accept="application/json" class="hidden" />
      </div>
    </div>

    ${canInstall ? `
      <div class="field">
        <label>${escapeHtml(t('settings.installLabel'))}</label>
        <button type="button" id="btn-install-app" class="btn btn-primary">
          ${renderIcon('brand', 'sm')} <span>${escapeHtml(t('settings.installBtn'))}</span>
        </button>
      </div>
    ` : ''}

    ${isIos && !isStandalone ? `
      <div class="card" style="background-color: var(--amber-soft); color: var(--amber-soft-text); border-color: var(--amber); font-size: 0.85rem; font-weight: 600; margin-bottom: 12px;">
        📱 ${escapeHtml(t('settings.iosTip'))}
      </div>
    ` : ''}

    <div style="display: flex; justify-content: flex-end; margin-top: 12px;">
      <button type="button" id="set-done" class="btn btn-primary">${escapeHtml(t('app.close'))}</button>
    </div>
  `;

  openModal(t('settings.title'), html, { icon: 'settings' });

  const installBtn = document.getElementById('btn-install-app');
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (installBtn.getAttribute('aria-disabled') === 'true') return;
      installBtn.setAttribute('aria-disabled', 'true');
      try {
        if (supportsWebInstall) {
          await navigator.install();
          showToast(t('settings.installSuccess'));
          installBtn.hidden = true;
        } else if (deferredInstallPrompt) {
          const promptEvent = deferredInstallPrompt;
          deferredInstallPrompt = undefined;
          await promptEvent.prompt();
          const { outcome } = await promptEvent.userChoice;
          showToast(outcome === 'accepted' ? t('settings.installSuccess') : t('settings.installCancelled'));
          if (outcome === 'accepted') installBtn.hidden = true;
        }
      } catch (error) {
        if (error?.name === 'AbortError') {
          showToast(t('settings.installCancelled'));
        }
      } finally {
        installBtn.removeAttribute('aria-disabled');
      }
    });
  }

  document.getElementById('set-theme').addEventListener('change', async (e) => {
    applyTheme(e.target.value);
    await saveSettings({ themeMode: e.target.value });
    renderShell();
  });

  document.getElementById('set-lang').addEventListener('change', async (e) => {
    setLanguage(e.target.value);
    await saveSettings({ language: e.target.value });
    closeModal();
    renderApp();
  });

  document.getElementById('set-curr').addEventListener('change', async (e) => {
    setDefaultCurrency(e.target.value);
    await saveSettings({ defaultCurrency: e.target.value });
    renderApp();
  });

  const notifBtn = document.getElementById('btn-req-notif');
  if (notifBtn) {
    notifBtn.addEventListener('click', async () => {
      if ('Notification' in window) {
        const result = await Notification.requestPermission();
        if (result === 'granted') {
          showToast(t('settings.notificationsGranted'));
          closeModal();
        } else {
          showToast(t('settings.notificationsDenied'));
        }
      }
    });
  }

  document.getElementById('btn-export-backup').addEventListener('click', async () => {
    const data = await exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `anotado-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(t('settings.backupExported'));
  });

  const openBackupImportModeModal = (parsed) => {
    const listsCount = Array.isArray(parsed.stores.shopping_lists) ? parsed.stores.shopping_lists.length : 0;
    const remCount = Array.isArray(parsed.stores.reminders) ? parsed.stores.reminders.length : 0;
    const notesCount = Array.isArray(parsed.stores.notes) ? parsed.stores.notes.length : 0;

    const modalHtml = `
      <div style="display: flex; flex-direction: column; gap: 12px;">
        <p style="margin: 0; color: var(--text-muted); font-size: 0.95rem;">
          ${escapeHtml(t('settings.importModeDesc'))}
        </p>
        <div class="card" style="background-color: var(--surface-subtle); font-size: 0.85rem; font-weight: 700; display: flex; align-items: center; gap: 14px; flex-wrap: wrap;">
          <span class="inline-with-icon">${renderIcon('market', 'sm')} ${listsCount}</span>
          <span class="inline-with-icon">${renderIcon('reminders', 'sm')} ${remCount}</span>
          <span class="inline-with-icon">${renderIcon('notes', 'sm')} ${notesCount}</span>
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 4px;">
          <button type="button" id="btn-backup-merge" class="btn btn-primary" style="width: 100%;">
            ➕ ${escapeHtml(t('settings.importModeMerge'))}
          </button>
          <button type="button" id="btn-backup-replace" class="btn btn-danger" style="width: 100%;">
            🔄 ${escapeHtml(t('settings.importModeReplace'))}
          </button>
          <button type="button" id="btn-backup-keep" class="btn btn-ghost" style="width: 100%;">
            🛡️ ${escapeHtml(t('settings.importModeKeep'))}
          </button>
        </div>
      </div>
    `;

    openModal(t('settings.importModeTitle'), modalHtml, { icon: 'import' });

    const runImport = async (mode, toastKey) => {
      try {
        await importAllData(parsed, { mode });
        showToast(t(toastKey));
        closeModal();
        await loadSettings();
        await renderApp();
      } catch {
        showToast(t('settings.backupError'));
      }
    };

    document.getElementById('btn-backup-merge').addEventListener('click', () => runImport('merge', 'settings.backupMerged'));
    document.getElementById('btn-backup-replace').addEventListener('click', () => runImport('replace', 'settings.backupImported'));
    document.getElementById('btn-backup-keep').addEventListener('click', () => closeModal());
  };

  const importInput = document.getElementById('input-import-file');
  document.getElementById('btn-import-backup').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || !parsed.stores) {
        throw new Error('Invalid backup');
      }
      openBackupImportModeModal(parsed);
    } catch {
      showToast(t('settings.backupError'));
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('set-done').addEventListener('click', closeModal);
}

function renderSidebar() {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;

  const items = [
    { key: 'home', iconHtml: renderIcon('home', 'md'), label: t('app.backToMenu') },
    { key: 'market', iconHtml: renderIcon('market', 'md'), label: t('home.marketTitle') },
    { key: 'reports', iconHtml: renderIcon('reports', 'md'), label: t('market.reportsBtn') },
    { key: 'reminders', iconHtml: renderIcon('reminders', 'md'), label: t('home.remindersTitle') },
    { key: 'notes', iconHtml: renderIcon('notes', 'md'), label: t('home.notesTitle') }
  ];

  sidebar.innerHTML = `
    <div class="brand">
      <div class="brand-icon" aria-hidden="true">${renderIcon('brand', 'lg')}</div>
      <div>
        <span class="brand-title">${escapeHtml(t('app.name'))}</span>
        <span class="brand-sub">${escapeHtml(t('app.tagline'))}</span>
      </div>
    </div>

    <nav class="nav-list">
      ${items.map((it) => `
        <button type="button" class="nav-item ${currentRoute === it.key ? 'active' : ''}" data-side-nav="${it.key}">
          <span class="nav-emoji" aria-hidden="true">${it.iconHtml}</span>
          <span>${escapeHtml(it.label)}</span>
        </button>
      `).join('')}
    </nav>

    <div style="margin-top: auto; padding-top: 16px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 8px;">
      <button type="button" id="side-settings-btn" class="btn btn-ghost" style="width: 100%; justify-content: flex-start;">
        ${renderIcon('settings', 'sm')} <span>${escapeHtml(t('app.settings'))}</span>
      </button>
    </div>
  `;

  sidebar.querySelectorAll('[data-side-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.getAttribute('data-side-nav')));
  });
  document.getElementById('side-settings-btn').addEventListener('click', openSettingsModal);
}

async function renderTopbar() {
  const topbar = document.getElementById('topbar');
  if (!topbar) return;

  const showBack = currentRoute !== 'home';
  const showListSelector = currentRoute === 'market' && Boolean(currentParams?.listId);

  let lists = [];
  if (showListSelector) {
    lists = await getAll('shopping_lists');
    lists.sort((a, b) => {
      if (Boolean(a.isArchived) !== Boolean(b.isArchived)) return a.isArchived ? 1 : -1;
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });
  }

  topbar.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px; flex-shrink: 0;">
      ${showBack ? `
        <button type="button" id="top-back-btn" class="btn btn-sm btn-ghost mobile-only">
          ◀ ${renderIcon('home', 'sm')} <span>${escapeHtml(t('app.backToMenu'))}</span>
        </button>
      ` : `
        <div class="brand mobile-only">
          <div class="brand-icon" aria-hidden="true">${renderIcon('brand', 'lg')}</div>
          <div>
            <span class="brand-title">${escapeHtml(t('app.name'))}</span>
            <span class="brand-sub">${escapeHtml(t('app.tagline'))}</span>
          </div>
        </div>
      `}
    </div>

    <div class="topbar-center">
      ${showListSelector && lists.length > 0 ? `
        <select id="topbar-list-select" class="topbar-select" aria-label="${escapeHtml(t('market.title'))}">
          ${lists.map((l) => `
            <option value="${escapeHtml(l.id)}" ${l.id === currentParams.listId ? 'selected' : ''}>
              ${l.isArchived ? '📦' : '🛒'} ${escapeHtml(l.title)}
            </option>
          `).join('')}
        </select>
      ` : ''}
    </div>

    <div style="display: flex; align-items: center; gap: 8px; flex-shrink: 0;">
      <button type="button" id="top-theme-btn" class="btn-icon" aria-label="${escapeHtml(t('settings.themeLabel'))}">
        ${isDarkActive() ? '☀️' : '🌙'}
      </button>
      <button type="button" id="top-settings-btn" class="btn-icon mobile-only" aria-label="${escapeHtml(t('app.settings'))}">
        ${renderIcon('settings', 'md')}
      </button>
    </div>
  `;

  const backBtn = document.getElementById('top-back-btn');
  if (backBtn) backBtn.addEventListener('click', () => navigate('home'));

  const listSelect = document.getElementById('topbar-list-select');
  if (listSelect) {
    listSelect.addEventListener('change', (e) => {
      navigate('market', { listId: e.target.value });
    });
  }

  document.getElementById('top-theme-btn').addEventListener('click', async () => {
    const next = getNextQuickToggleMode();
    applyTheme(next);
    await saveSettings({ themeMode: next });
    renderShell();
  });

  document.getElementById('top-settings-btn').addEventListener('click', openSettingsModal);
}

async function renderShell() {
  renderSidebar();
  await renderTopbar();
  const toastRoot = document.getElementById('toast-root');
  if (toastRoot) toastRoot.setAttribute('aria-label', t('app.notificationsRegion'));
}

function buildHashForRoute(route, params = {}) {
  if (route === 'market') {
    return params?.listId ? `#market/${params.listId}` : '#market';
  }
  if (route === 'reports') return '#reports';
  if (route === 'reminders') return '#reminders';
  if (route === 'notes') return '#notes';
  return '#home';
}

export async function navigate(route, params = {}, { pushHistory = true } = {}) {
  currentRoute = route;
  currentParams = params;

  const targetHash = buildHashForRoute(route, params);
  if (window.history) {
    if (pushHistory && window.location.hash !== targetHash) {
      window.history.pushState({ route, params }, '', targetHash);
    } else if (!pushHistory) {
      window.history.replaceState({ route, params }, '', targetHash);
    }
  }

  const focusContent = () => {
    document.getElementById('content')?.focus({ preventScroll: true });
  };

  if (typeof document.startViewTransition === 'function') {
    const transition = document.startViewTransition(async () => {
      await renderApp();
    });
    await transition.finished.catch(() => {});
    focusContent();
  } else {
    await renderApp();
    focusContent();
  }
}

async function renderApp() {
  const seq = ++renderSeq;
  await renderShell();
  if (seq !== renderSeq) return;

  const content = document.getElementById('content');
  const stickyBar = document.getElementById('sticky-bar');
  stickyBar.classList.add('hidden');
  stickyBar.innerHTML = '';

  const context = { navigate, params: currentParams };

  if (currentRoute === 'market') {
    await renderMarket(content, stickyBar, context);
  } else if (currentRoute === 'reports') {
    await renderReports(content, context);
  } else if (currentRoute === 'reminders') {
    await renderReminders(content, context);
  } else if (currentRoute === 'notes') {
    await renderNotes(content, context);
  } else {
    await renderHome(content, context);
  }
}

function parseHashRoute() {
  const hash = window.location.hash || '';
  const marketMatch = hash.match(/^#market\/([a-zA-Z0-9-]+)$/);
  if (marketMatch) {
    return { route: 'market', params: { listId: marketMatch[1] } };
  }
  if (hash === '#market') return { route: 'market', params: {} };
  if (hash === '#reports') return { route: 'reports', params: {} };
  if (hash === '#reminders') return { route: 'reminders', params: {} };
  if (hash === '#notes') return { route: 'notes', params: {} };
  if (hash === '#home') return { route: 'home', params: {} };

  const importMatch = hash.match(/^#import\/([A-Za-z0-9\-_]+)$/);
  if (importMatch) {
    return { route: 'import_list', params: { token: importMatch[1] } };
  }
  return null;
}

async function handleImportToken(token) {
  if (window.history && window.history.replaceState) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  try {
    const entries = await decodeSharePayloads(token);
    const isSingle = entries.length === 1;
    const summaryLabel = isSingle
      ? `"${entries[0].list.title}" (${entries[0].items.length} ${t('home.itemsOnList')})`
      : `${entries.length} ${t('market.listsCount')} (${entries.map((e) => e.list.title).join(', ')})`;
    const confirmed = await confirmModal({
      title: t('market.importConfirmTitle'),
      message: `${isSingle ? t('market.importConfirmMsg') : t('market.importConfirmMultiMsg')} ${summaryLabel}`,
      confirmLabel: t('market.importBtn'),
      cancelLabel: t('app.cancel'),
      danger: false
    });
    if (confirmed) {
      const created = await importShoppingLists(entries);
      showToast(isSingle ? t('market.importSuccessToast') : `${created.length} ${t('market.importMultiSuccessToast')}`);
      await navigate('market', created.length === 1 ? { listId: created[0].id } : {});
      return;
    }
  } catch {
    showToast(t('market.importErrorToast'));
  }
  await navigate('market');
}

function initStickyBarObserver() {
  const stickyBar = document.getElementById('sticky-bar');
  const content = document.getElementById('content');
  if (!stickyBar || !content || typeof ResizeObserver === 'undefined') return;

  const observer = new ResizeObserver(() => {
    if (stickyBar.classList.contains('hidden')) {
      content.style.paddingBottom = '';
    } else {
      content.style.paddingBottom = `${stickyBar.offsetHeight + 28}px`;
    }
  });
  observer.observe(stickyBar);
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'OPEN_LIST' && event.data.listId) {
      navigate('market', { listId: event.data.listId });
    }
  });

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  const promptUpdate = (worker) => {
    if (!worker) return;
    showToast(t('app.updateAvailable'), {
      durationMs: 0,
      actionLabel: t('app.updateNow'),
      onAction: () => worker.postMessage({ type: 'SKIP_WAITING' })
    });
  };

  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    if (reg.waiting) {
      promptUpdate(reg.waiting);
    }
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      if (!next) return;
      next.addEventListener('statechange', () => {
        if (next.state === 'installed' && navigator.serviceWorker.controller) {
          promptUpdate(next);
        }
      });
    });
  } catch {
    // Registro SW omitido en contextos no seguros
  }
}

async function init() {
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  await loadSettings();
  initThemeListener(() => renderShell());
  initFormValidationSync();
  initStickyBarObserver();

  const initialHash = parseHashRoute();
  if (initialHash && initialHash.route !== 'import_list') {
    currentRoute = initialHash.route;
    currentParams = initialHash.params;
  }

  if (window.history && (!initialHash || initialHash.route !== 'import_list')) {
    window.history.replaceState(
      { route: currentRoute, params: currentParams },
      '',
      buildHashForRoute(currentRoute, currentParams)
    );
  }

  window.addEventListener('popstate', (event) => {
    const parsed = parseHashRoute();
    if (parsed?.route === 'import_list') {
      handleImportToken(parsed.params.token);
      return;
    }
    const target = event.state?.route
      ? { route: event.state.route, params: event.state.params || {} }
      : (parsed || { route: 'home', params: {} });
    navigate(target.route, target.params, { pushHistory: false });
  });

  window.addEventListener('hashchange', () => {
    const next = parseHashRoute();
    if (!next) return;
    if (next.route === 'import_list') {
      handleImportToken(next.params.token);
      return;
    }
    const currentHash = buildHashForRoute(currentRoute, currentParams);
    const nextHash = buildHashForRoute(next.route, next.params);
    if (nextHash !== currentHash) {
      navigate(next.route, next.params, { pushHistory: false });
    }
  });

  await renderApp();
  registerServiceWorker();

  if (initialHash && initialHash.route === 'import_list') {
    handleImportToken(initialHash.params.token);
  }

  // Verificación periódica de recordatorios vencidos
  const openLinked = (listId) => navigate('market', { listId });
  checkDueReminders(openLinked);
  setInterval(() => checkDueReminders(openLinked), 30000);
}

init();
