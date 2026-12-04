/**
 * Módulo 0: Motor de Temas (Claro / Oscuro / Automático del Sistema)
 * Mantiene sincronizados <meta name="color-scheme">, localStorage y [data-theme].
 */

const STORAGE_KEY = 'anotado-color-scheme';
let currentThemeMode = 'system'; // 'system' | 'light' | 'dark'
let mediaQuery = null;

/**
 * Devuelve la preferencia actual del sistema operativo ('dark' o 'light').
 */
export function getSystemTheme() {
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Resuelve si el tema efectivo actual es oscuro.
 */
export function isDarkActive() {
  if (currentThemeMode === 'dark') return true;
  if (currentThemeMode === 'light') return false;
  return getSystemTheme() === 'dark';
}

/**
 * Calcula el siguiente modo para el botón rápido de barra superior:
 * si el destino coincide con el sistema, revierte a 'system' en lugar de fijar un override.
 */
export function getNextQuickToggleMode() {
  const target = isDarkActive() ? 'light' : 'dark';
  return target === getSystemTheme() ? 'system' : target;
}

/**
 * Aplica el tema al documento HTML, persiste en localStorage y actualiza meta tags.
 */
export function applyTheme(mode = currentThemeMode) {
  currentThemeMode = ['system', 'light', 'dark'].includes(mode) ? mode : 'system';
  const effective = isDarkActive() ? 'dark' : 'light';

  document.documentElement.setAttribute('data-theme', effective);

  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) {
    metaScheme.setAttribute('content', currentThemeMode === 'system' ? 'light dark' : currentThemeMode);
  }

  try {
    if (currentThemeMode === 'system') {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, currentThemeMode);
    }
  } catch {
    // Almacenamiento local bloqueado
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', effective === 'dark' ? '#090d16' : '#10b981');
  }
}

export function getThemeMode() {
  return currentThemeMode;
}

/**
 * Inicializa la escucha en tiempo real de cambios del sistema operativo y entre pestañas.
 */
export function initThemeListener(onSystemChange) {
  if (window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (currentThemeMode === 'system') {
        applyTheme('system');
        if (typeof onSystemChange === 'function') onSystemChange();
      }
    };
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handler);
    }
  }

  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      applyTheme(e.newValue || 'system');
      if (typeof onSystemChange === 'function') onSystemChange();
    }
  });
}
