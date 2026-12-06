/**
 * Módulo 0: Catálogo centralizado de iconos SVG vectoriales de Anotado.
 * Fuente única de verdad para todos los archivos en assets/anotado-iconos-svg/.
 */

export const ICON_BASE_PATH = './assets/anotado-iconos-svg';

export const ICONS = Object.freeze({
  brand: `${ICON_BASE_PATH}/anotado-isotipo-bueno.svg`,
  home: `${ICON_BASE_PATH}/home.svg`,
  market: `${ICON_BASE_PATH}/ir-de-compras.svg`,
  reminders: `${ICON_BASE_PATH}/mis-recordatorios.svg`,
  notes: `${ICON_BASE_PATH}/notas-y-apuntes.svg`,
  reports: `${ICON_BASE_PATH}/reportes.svg`,
  settings: `${ICON_BASE_PATH}/configuracion.svg`,
  export: `${ICON_BASE_PATH}/exportar.svg`,
  import: `${ICON_BASE_PATH}/importar.svg`,
  shareQr: `${ICON_BASE_PATH}/compartir-qr.svg`,
  catFood: `${ICON_BASE_PATH}/categoria-alimentos.svg`,
  catHealth: `${ICON_BASE_PATH}/categoria-salud.svg`,
  catBills: `${ICON_BASE_PATH}/categoria-pagos.svg`
});

export const FOOD_MARKET_CATEGORIES = new Set([
  'Abarrotes',
  'Lácteos',
  'Carnes',
  'Verduras',
  'Panadería'
]);

const SIZE_PIXELS = Object.freeze({
  sm: 20,
  md: 26,
  lg: 42
});

/**
 * Devuelve la ruta relativa de un icono SVG registrado.
 * @param {keyof typeof ICONS} name
 * @returns {string}
 */
export function getIconSrc(name) {
  return ICONS[name] || '';
}

/**
 * Renderiza un icono SVG vectorial como <img> accesible y compatible con caché offline.
 * @param {keyof typeof ICONS} name
 * @param {'sm'|'md'|'lg'} [size='sm']
 * @param {{ className?: string, alt?: string, decorative?: boolean }} [options]
 * @returns {string}
 */
export function renderIcon(name, size = 'sm', { className = '', alt = '', decorative = true } = {}) {
  const src = getIconSrc(name);
  if (!src) return '';
  const px = SIZE_PIXELS[size] || SIZE_PIXELS.sm;
  const variantClass = name === 'brand' ? ' app-icon-brand' : '';
  const extraClass = className ? ` ${className}` : '';
  const ariaAttr = decorative ? ' aria-hidden="true"' : '';
  const altText = decorative ? '' : String(alt).replace(/"/g, '&quot;');
  return `<img src="${src}" class="app-icon icon-${size}${variantClass}${extraClass}" width="${px}" height="${px}" alt="${altText}"${ariaAttr} decoding="async" />`;
}

/**
 * Devuelve la clave de icono SVG para categorías de alimentos en Compras, o null si no aplica.
 * @param {string} category
 * @returns {keyof typeof ICONS | null}
 */
export function getMarketCategoryIconName(category) {
  return FOOD_MARKET_CATEGORIES.has(category) ? 'catFood' : null;
}
