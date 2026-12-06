/**
 * Módulo 4: Supermercado & Calculadora Inteligente en Góndola
 * Cálculo reactivo en vivo, barra de presupuesto, historial de precios y exportación a WhatsApp.
 */

import { createId, deleteByIndex, deleteRecord, getAll, getById, getByIndex, putRecord } from '../core/db.js';
import { t } from '../core/i18n.js';
import { CURRENCIES, formatMoney, getDefaultCurrency, parseNumericInput, parseQuantityInput } from '../core/currency.js';
import { closeModal, confirmModal, escapeHtml, openModal, showToast } from '../core/ui.js';
import { getMarketCategoryIconName, renderIcon } from '../core/icons.js';
import { generateQrSvg } from '../core/qr.js';

const CATEGORY_KEYS = ['Abarrotes', 'Lácteos', 'Carnes', 'Verduras', 'Panadería', 'Limpieza', 'Perfumería', 'Otros'];
const UNIT_KEYS = ['un', 'kg', 'g', 'L'];
const UNIT_STEPS = {
  un: { step: 1, min: 1 },
  kg: { step: 0.5, min: 0.5 },
  g: { step: 100, min: 100 },
  L: { step: 0.5, min: 0.5 }
};

let selectedCategory = 'ALL';
let lastRenderedListId = null;

async function touchList(list) {
  if (!list) return;
  list.updatedAt = Date.now();
  await putRecord('shopping_lists', list);
}

export async function shareOrCopy({ title, text, url, successToast, fallbackTitle }) {
  if (navigator.share) {
    try {
      await navigator.share(url ? { title, text, url } : { title, text });
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') return false;
    }
  }

  const content = url || text;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content);
      showToast(successToast);
      return true;
    } catch {
      // Respaldo con texto seleccionable cuando falla clipboard
    }
  }

  openModal(
    fallbackTitle,
    `
      <div class="field">
        <label for="manual-copy-area">${escapeHtml(t('market.manualCopyHint'))}</label>
        <textarea id="manual-copy-area" class="textarea" readonly rows="4">${escapeHtml(content)}</textarea>
      </div>
      <div style="display: flex; justify-content: flex-end;">
        <button type="button" id="manual-copy-close" class="btn btn-primary">${escapeHtml(t('app.close'))}</button>
      </div>
    `
  );
  const area = document.getElementById('manual-copy-area');
  if (area) {
    area.focus();
    area.select();
  }
  document.getElementById('manual-copy-close')?.addEventListener('click', () => closeModal());
  return false;
}

/**
 * Calcula los totales de una lista usando aritmética entera (centavos) para evitar errores de punto flotante.
 */
export function calculateListTotals(items, budgetLimit = 0, currencyCode = getDefaultCurrency()) {
  const decimals = CURRENCIES[currencyCode]?.decimals ?? 2;
  const factor = Math.pow(10, decimals);

  let cartMinor = 0;
  let estMinor = 0;
  let inCartCount = 0;

  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    const priceMinor = Math.round((Number(item.unitPrice) || 0) * factor);
    const subMinor = Math.round(qty * priceMinor);
    estMinor += subMinor;
    if (item.inCart) {
      cartMinor += subMinor;
      inCartCount += 1;
    }
  }

  const totalInCart = cartMinor / factor;
  const totalEstimated = estMinor / factor;
  const budgetMinor = Math.round((Number(budgetLimit) || 0) * factor);

  const hasBudget = budgetMinor > 0;
  const budgetDiff = (budgetMinor - estMinor) / factor;
  const isExceeded = hasBudget && estMinor > budgetMinor;
  const progressPct = hasBudget ? Math.min(100, (estMinor / budgetMinor) * 100) : 0;

  return {
    totalInCart,
    totalEstimated,
    inCartCount,
    totalCount: items.length,
    hasBudget,
    budgetDiff,
    isExceeded,
    progressPct
  };
}

/**
 * Convierte un timestamp en fecha local YYYY-MM-DD para <input type="date">.
 */
export function toLocalDateInputValue(ms = Date.now()) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Convierte YYYY-MM-DD a mediodía local en ms para evitar desfases de zona horaria.
 */
export function parseLocalDateToNoonMs(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return Date.now();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0).getTime();
}

/**
 * Construye el resumen congelado de una compra cerrada (gastado real vs presupuesto y desglose por categoría).
 */
export function buildCompletedSummary(items, budgetLimit = 0, currencyCode = getDefaultCurrency(), onlyChecked = true) {
  const listItems = Array.isArray(items) ? items : [];
  const decimals = CURRENCIES[currencyCode]?.decimals ?? 2;
  const factor = Math.pow(10, decimals);

  const hasChecked = listItems.some((it) => it.inCart);
  const purchased = onlyChecked && hasChecked ? listItems.filter((it) => it.inCart) : listItems;

  let totalMinor = 0;
  const catAccum = new Map();

  for (const item of purchased) {
    const qty = Number(item.quantity) || 0;
    const priceMinor = Math.round((Number(item.unitPrice) || 0) * factor);
    const subMinor = Math.round(qty * priceMinor);
    totalMinor += subMinor;

    const cat = CATEGORY_KEYS.includes(item.category) ? item.category : 'Otros';
    const prev = catAccum.get(cat) || { minor: 0, count: 0 };
    prev.minor += subMinor;
    prev.count += 1;
    catAccum.set(cat, prev);
  }

  const byCategory = {};
  for (const [cat, val] of catAccum.entries()) {
    byCategory[cat] = {
      spent: val.minor / factor,
      count: val.count
    };
  }

  return {
    totalSpent: totalMinor / factor,
    budgetLimit: Number(budgetLimit) || 0,
    boughtCount: purchased.length,
    totalItemsCount: listItems.length,
    byCategory
  };
}

function formatPurchaseDateLabel(list) {
  const ms = list.completedDate
    ? parseLocalDateToNoonMs(list.completedDate)
    : (list.completedAt || list.updatedAt || list.createdAt);
  if (!ms) return '';
  return new Date(ms).toLocaleDateString(t('app.localeCode'), {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function openFinishPurchaseModal(list, allItems, onConfirmed) {
  const inCartCount = allItems.filter((it) => it.inCart).length;
  const defaultDate = list.completedDate || toLocalDateInputValue();

  const renderPreview = (onlyChecked) => {
    const summary = buildCompletedSummary(allItems, list.budgetLimit, list.currency, onlyChecked);
    return `
      <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 6px;">
        <span style="font-size: 0.9rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('market.spentLabel'))}:</span>
        <strong class="mono-num" style="font-size: 1.2rem; color: var(--primary);">${escapeHtml(formatMoney(summary.totalSpent, list.currency))}</strong>
      </div>
      ${summary.budgetLimit > 0 ? `
        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 6px;">
          <span style="font-size: 0.85rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('market.budgetLabel'))}:</span>
          <strong class="mono-num">${escapeHtml(formatMoney(summary.budgetLimit, list.currency))}</strong>
        </div>
      ` : ''}
      <div style="font-size: 0.85rem; color: var(--text-muted); font-weight: 600;">
        ${summary.boughtCount} / ${summary.totalItemsCount} ${escapeHtml(t('market.boughtItemsCount'))}
      </div>
    `;
  };

  const html = `
    <form id="finish-purchase-form">
      <div class="field">
        <label for="finish-date">${escapeHtml(t('market.purchaseDateLabel'))}</label>
        <input id="finish-date" class="input" type="date" required value="${escapeHtml(defaultDate)}" />
      </div>

      ${inCartCount > 0 ? `
        <label class="switch-row" style="margin-bottom: 14px;">
          <span style="font-weight: 700; font-size: 0.92rem;">${escapeHtml(t('market.onlyCheckedLabel'))}</span>
          <input id="finish-only-checked" type="checkbox" checked />
        </label>
      ` : `
        <div class="card" style="margin-bottom: 14px; background-color: var(--surface-subtle); font-size: 0.85rem; color: var(--text-muted);">
          ${escapeHtml(t('market.noCheckedHint'))}
        </div>
      `}

      <div id="finish-preview-box" class="card" style="background-color: var(--surface-subtle); margin-bottom: 16px;">
        ${renderPreview(true)}
      </div>

      <div style="display: flex; gap: 10px; justify-content: flex-end;">
        <button type="button" class="btn btn-ghost" id="finish-cancel">${escapeHtml(t('app.cancel'))}</button>
        <button type="submit" class="btn btn-primary">✓ ${escapeHtml(t('market.finishConfirmBtn'))}</button>
      </div>
    </form>
  `;

  openModal(t('market.finishModalTitle'), html);

  const onlyCheckedInput = document.getElementById('finish-only-checked');
  const previewBox = document.getElementById('finish-preview-box');
  if (onlyCheckedInput && previewBox) {
    onlyCheckedInput.addEventListener('change', () => {
      previewBox.innerHTML = renderPreview(onlyCheckedInput.checked);
    });
  }

  document.getElementById('finish-cancel').addEventListener('click', () => closeModal());

  document.getElementById('finish-purchase-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const dateVal = document.getElementById('finish-date').value || toLocalDateInputValue();
    const onlyChecked = onlyCheckedInput ? onlyCheckedInput.checked : false;
    const summary = buildCompletedSummary(allItems, list.budgetLimit, list.currency, onlyChecked);

    list.isArchived = true;
    list.completedDate = dateVal;
    list.completedAt = parseLocalDateToNoonMs(dateVal);
    list.completedSummary = summary;
    list.updatedAt = Date.now();

    await putRecord('shopping_lists', list);
    closeModal();
    showToast(t('market.listArchived'));
    onConfirmed();
  });
}

/**
 * Formatea la lista de compras en texto plano para compartir por WhatsApp / Mensajería.
 */
export function formatListForShare(list, items) {
  const totals = calculateListTotals(items, list.budgetLimit, list.currency);
  const lines = [`🛒 *${list.title}*`, ''];

  for (const item of items) {
    const mark = item.inCart ? '[✓]' : '[ ]';
    const sub = formatMoney(item.quantity * item.unitPrice, list.currency);
    lines.push(`${mark} ${item.name} (x${item.quantity}) - ${sub}`);
  }

  lines.push('');
  lines.push(`*${t('market.inCart')}:* ${formatMoney(totals.totalInCart, list.currency)}`);
  lines.push(`*${t('market.totalProjected')}:* ${formatMoney(totals.totalEstimated, list.currency)}`);
  if (totals.hasBudget) {
    lines.push(`*${t('market.budgetLabel')}:* ${formatMoney(list.budgetLimit, list.currency)}`);
  }

  return lines.join('\n');
}

/**
 * Construye el objeto JSON estándar para exportar una lista individual.
 */
export function buildListExportPayload(list, items) {
  return {
    app: 'Anotado',
    type: 'shopping_list',
    version: 1,
    exportedAt: new Date().toISOString(),
    list: {
      title: list.title,
      currency: CURRENCIES[list.currency] ? list.currency : getDefaultCurrency(),
      budgetLimit: Number(list.budgetLimit) || 0
    },
    items: (items || []).map((it) => ({
      name: String(it.name || '').trim(),
      category: CATEGORY_KEYS.includes(it.category) ? it.category : 'Otros',
      quantity: Number(it.quantity) || 1,
      unit: UNIT_STEPS[it.unit] ? it.unit : 'un',
      unitPrice: Number(it.unitPrice) || 0,
      inCart: Boolean(it.inCart)
    }))
  };
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(token) {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(bytes) {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function decompressDeflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Construye el objeto JSON estándar para exportar una o varias listas.
 */
export function buildListsBundleExportPayload(entries) {
  const listEntries = (entries || []).filter((e) => e && e.list);
  if (listEntries.length === 1) {
    return buildListExportPayload(listEntries[0].list, listEntries[0].items || []);
  }
  return {
    app: 'Anotado',
    type: 'shopping_lists_bundle',
    version: 1,
    exportedAt: new Date().toISOString(),
    lists: listEntries.map((e) => {
      const single = buildListExportPayload(e.list, e.items || []);
      return { list: single.list, items: single.items };
    })
  };
}

function encodeCompactEntry(list, items) {
  return {
    v: 2,
    t: String(list.title || t('market.title')),
    c: CURRENCIES[list.currency] ? list.currency : getDefaultCurrency(),
    b: Number(list.budgetLimit) || 0,
    i: (items || []).map((it) => [
      String(it.name || '').trim(),
      Math.max(0, CATEGORY_KEYS.indexOf(it.category)),
      Number(it.quantity) || 1,
      Math.max(0, UNIT_KEYS.indexOf(it.unit || 'un')),
      Number(it.unitPrice) || 0,
      it.inCart ? 1 : 0
    ])
  };
}

/**
 * Codifica una lista y sus productos usando índices numéricos + compresión deflate-raw (prefijo z_).
 */
export async function encodeListToShareLink(list, items) {
  const compact = encodeCompactEntry(list, items);
  const rawBytes = new TextEncoder().encode(JSON.stringify(compact));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await compressDeflateRaw(rawBytes);
      return `z_${bytesToBase64Url(compressed)}`;
    } catch {
      // Fallback sin compresión si el navegador falla
    }
  }
  return `p_${bytesToBase64Url(rawBytes)}`;
}

/**
 * Codifica 1 o varias listas en un enlace compartible (#import/z_...).
 */
export async function encodeListsToShareLink(entries) {
  const listEntries = (entries || []).filter((e) => e && e.list);
  if (listEntries.length === 1) {
    return encodeListToShareLink(listEntries[0].list, listEntries[0].items || []);
  }
  const bundle = {
    v: 3,
    l: listEntries.map((e) => encodeCompactEntry(e.list, e.items || []))
  };
  const rawBytes = new TextEncoder().encode(JSON.stringify(bundle));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await compressDeflateRaw(rawBytes);
      return `z_${bytesToBase64Url(compressed)}`;
    } catch {
      // Fallback sin compresión
    }
  }
  return `p_${bytesToBase64Url(rawBytes)}`;
}

/**
 * Valida y normaliza un objeto decodificado (formato archivo, enlace v2 indexado o enlace v1).
 */
export function parseListImportPayload(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid payload');
  }

  // Formato archivo (.anotado.json)
  if (data.type === 'shopping_list' && data.list && Array.isArray(data.items)) {
    const title = String(data.list.title || '').trim();
    if (!title) throw new Error('Missing title');
    return {
      list: {
        title,
        currency: CURRENCIES[data.list.currency] ? data.list.currency : getDefaultCurrency(),
        budgetLimit: Math.max(0, Number(data.list.budgetLimit) || 0)
      },
      items: data.items
        .filter((it) => it && String(it.name || '').trim())
        .map((it) => ({
          name: String(it.name).trim(),
          category: CATEGORY_KEYS.includes(it.category) ? it.category : 'Otros',
          quantity: Math.max(0.1, Number(it.quantity) || 1),
          unit: UNIT_STEPS[it.unit] ? it.unit : 'un',
          unitPrice: Math.max(0, Number(it.unitPrice) || 0),
          inCart: Boolean(it.inCart)
        }))
    };
  }

  // Formato compacto v2 (índices numéricos) o v1 (texto)
  if ((data.v === 2 || data.v === 1) && typeof data.t === 'string' && Array.isArray(data.i)) {
    const title = data.t.trim();
    if (!title) throw new Error('Missing title');
    return {
      list: {
        title,
        currency: CURRENCIES[data.c] ? data.c : getDefaultCurrency(),
        budgetLimit: Math.max(0, Number(data.b) || 0)
      },
      items: data.i
        .filter((row) => Array.isArray(row) && String(row[0] || '').trim())
        .map((row) => {
          const cat = typeof row[1] === 'number'
            ? (CATEGORY_KEYS[row[1]] || 'Otros')
            : (CATEGORY_KEYS.includes(row[1]) ? row[1] : 'Otros');
          const unit = typeof row[3] === 'number'
            ? (UNIT_KEYS[row[3]] || 'un')
            : (UNIT_STEPS[row[3]] ? row[3] : 'un');
          return {
            name: String(row[0]).trim(),
            category: cat,
            quantity: Math.max(0.1, Number(row[2]) || 1),
            unit,
            unitPrice: Math.max(0, Number(row[4]) || 0),
            inCart: Boolean(row[5])
          };
        })
    };
  }

  throw new Error('Unsupported format');
}

/**
 * Normaliza 1 o varias listas desde un JSON o paquete decodificado.
 * @returns {Array<{ list: object, items: Array<object> }>}
 */
export function parseListsImportPayload(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid payload');
  }
  if (data.type === 'shopping_lists_bundle' && Array.isArray(data.lists) && data.lists.length > 0) {
    return data.lists.map((entry) => parseListImportPayload({
      type: 'shopping_list',
      list: entry?.list,
      items: entry?.items
    }));
  }
  if (data.v === 3 && Array.isArray(data.l) && data.l.length > 0) {
    return data.l.map((entry) => parseListImportPayload(entry));
  }
  return [parseListImportPayload(data)];
}

/**
 * Decodifica una URL, hash o JSON en un arreglo de listas normalizadas.
 */
export async function decodeSharePayloads(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!raw) throw new Error('Empty input');

  if (raw.startsWith('{')) {
    return parseListsImportPayload(JSON.parse(raw));
  }

  let token = raw;
  const hashMatch = raw.match(/#import\/([A-Za-z0-9\-_]+)/);
  if (hashMatch) {
    token = hashMatch[1];
  } else {
    token = token.replace(/^#?import\//, '');
  }

  let jsonBytes;
  if (token.startsWith('z_')) {
    jsonBytes = await decompressDeflateRaw(base64UrlToBytes(token.slice(2)));
  } else if (token.startsWith('p_')) {
    jsonBytes = base64UrlToBytes(token.slice(2));
  } else {
    jsonBytes = base64UrlToBytes(token);
  }

  const jsonStr = new TextDecoder().decode(jsonBytes);
  return parseListsImportPayload(JSON.parse(jsonStr));
}

/**
 * Decodifica una URL completa, hash #import/..., token comprimido (z_), plano (p_/v1) o JSON directo (lista única).
 */
export async function decodeSharePayload(rawInput) {
  const entries = await decodeSharePayloads(rawInput);
  return entries[0];
}

/**
 * Guarda una lista importada y sus productos en IndexedDB con nuevos IDs locales.
 */
export async function importShoppingList(parsed) {
  const now = Date.now();
  const newList = {
    id: createId(),
    title: parsed.list.title,
    currency: parsed.list.currency,
    budgetLimit: parsed.list.budgetLimit,
    isArchived: false,
    createdAt: now,
    updatedAt: now
  };
  await putRecord('shopping_lists', newList);

  for (let idx = 0; idx < parsed.items.length; idx++) {
    const it = parsed.items[idx];
    await putRecord('products', {
      id: createId(),
      listId: newList.id,
      name: it.name,
      category: it.category,
      quantity: it.quantity,
      unit: it.unit,
      unitPrice: it.unitPrice,
      inCart: it.inCart,
      createdAt: now + idx
    });
  }

  return newList;
}

/**
 * Guarda múltiples listas importadas agregándolas sin borrar las existentes.
 */
export async function importShoppingLists(parsedEntries) {
  const created = [];
  for (const entry of (parsedEntries || [])) {
    created.push(await importShoppingList(entry));
  }
  return created;
}

function openListModal(existingList, onSaved) {
  const isEdit = Boolean(existingList);
  const curr = existingList?.currency || getDefaultCurrency();

  const html = `
    <form id="list-form">
      <div class="field">
        <label for="list-title">${escapeHtml(t('market.title'))}</label>
        <input id="list-title" class="input" type="text" required
          placeholder="${escapeHtml(t('market.listNamePlaceholder'))}"
          value="${escapeHtml(existingList?.title || '')}" />
      </div>

      <div class="grid-2">
        <div class="field">
          <label for="list-currency">${escapeHtml(t('settings.currencyLabel'))}</label>
          <select id="list-currency" class="select">
            ${Object.values(CURRENCIES).map((c) => `
              <option value="${c.code}" ${c.code === curr ? 'selected' : ''}>${c.code} (${c.symbol})</option>
            `).join('')}
          </select>
        </div>

        <div class="field">
          <label for="list-budget">${escapeHtml(t('market.budgetLabel'))}</label>
          <input id="list-budget" class="input" type="text" inputmode="decimal"
            placeholder="0"
            value="${escapeHtml(existingList?.budgetLimit > 0 ? existingList.budgetLimit : '')}" />
        </div>
      </div>

      <div style="display: flex; gap: 10px; justify-content: flex-end; margin-top: 12px;">
        <button type="button" class="btn btn-ghost" id="list-cancel">${escapeHtml(t('app.cancel'))}</button>
        <button type="submit" class="btn btn-primary">${escapeHtml(t('app.save'))}</button>
      </div>
    </form>
  `;

  openModal(isEdit ? t('app.edit') : t('market.newList'), html);
  document.getElementById('list-cancel').addEventListener('click', closeModal);

  document.getElementById('list-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('list-title').value.trim();
    if (!title) return;

    const currency = document.getElementById('list-currency').value;
    const record = {
      id: existingList?.id || createId(),
      title,
      currency,
      budgetLimit: parseNumericInput(document.getElementById('list-budget').value, currency),
      isArchived: existingList?.isArchived || false,
      createdAt: existingList?.createdAt || Date.now(),
      updatedAt: Date.now()
    };

    await putRecord('shopping_lists', record);
    closeModal();
    onSaved(record);
  });
}

async function openProductModal(list, existingItem, onSaved) {
  const isEdit = Boolean(existingItem);
  const priceHistory = await getAll('price_history');
  const historyMap = new Map(priceHistory.map((h) => [h.nameKey, h]));

  const html = `
    <form id="product-form">
      <div class="field">
        <label for="prod-name">${escapeHtml(t('market.productName'))}</label>
        <input id="prod-name" class="input" type="text" required autocomplete="off"
          placeholder="${escapeHtml(t('market.productPlaceholder'))}"
          value="${escapeHtml(existingItem?.name || '')}" />
        <div id="price-suggestion-box" class="hidden" style="margin-top: 4px;"></div>
      </div>

      <div class="field">
        <label for="prod-cat">${escapeHtml(t('market.category'))}</label>
        <select id="prod-cat" class="select">
          ${CATEGORY_KEYS.map((key) => `
            <option value="${key}" ${(existingItem?.category || 'Abarrotes') === key ? 'selected' : ''}>
              ${escapeHtml(t('market.categories.' + key))}
            </option>
          `).join('')}
        </select>
      </div>

      <div class="grid-2">
        <div class="field">
          <label for="prod-qty">${escapeHtml(t('market.quantity'))}</label>
          <input id="prod-qty" class="input" type="text" inputmode="decimal" required
            value="${escapeHtml(existingItem?.quantity ?? 1)}" />
        </div>

        <div class="field">
          <label for="prod-unit">${escapeHtml(t('market.unitLabel'))}</label>
          <select id="prod-unit" class="select">
            ${Object.keys(UNIT_STEPS).map((u) => `
              <option value="${u}" ${(existingItem?.unit || 'un') === u ? 'selected' : ''}>${escapeHtml(t('market.units.' + u))}</option>
            `).join('')}
          </select>
        </div>
      </div>

      <div class="field">
        <label for="prod-price">${escapeHtml(t('market.unitPrice'))} (${escapeHtml(list.currency)})</label>
        <input id="prod-price" class="input" type="text" inputmode="decimal"
          placeholder="0"
          value="${escapeHtml(existingItem?.unitPrice ?? '')}" />
      </div>

      <div style="padding: 12px; border-radius: 12px; background-color: var(--surface-subtle); border: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
        <span style="font-weight: 700;">${escapeHtml(t('market.subtotal'))}:</span>
        <span id="prod-live-sub" class="mono-num" style="font-size: 1.2rem; color: var(--primary);">
          ${escapeHtml(formatMoney((existingItem?.quantity || 1) * (existingItem?.unitPrice || 0), list.currency))}
        </span>
      </div>

      <div style="display: flex; gap: 10px; justify-content: flex-end;">
        <button type="button" class="btn btn-ghost" id="prod-cancel">${escapeHtml(t('app.cancel'))}</button>
        <button type="submit" class="btn btn-primary">${escapeHtml(t('app.save'))}</button>
      </div>
    </form>
  `;

  openModal(isEdit ? t('market.editItem') : t('market.addItem'), html);

  const nameInput = document.getElementById('prod-name');
  const qtyInput = document.getElementById('prod-qty');
  const priceInput = document.getElementById('prod-price');
  const catSelect = document.getElementById('prod-cat');
  const liveSub = document.getElementById('prod-live-sub');
  const suggestionBox = document.getElementById('price-suggestion-box');

  function refreshSubtotal() {
    const q = parseQuantityInput(qtyInput.value);
    const p = parseNumericInput(priceInput.value, list.currency);
    liveSub.textContent = formatMoney(q * p, list.currency);
  }

  qtyInput.addEventListener('input', refreshSubtotal);
  priceInput.addEventListener('input', refreshSubtotal);

  nameInput.addEventListener('input', () => {
    const key = `${nameInput.value.trim().toLowerCase()}::${list.currency}`;
    const match = historyMap.get(key);
    if (match && match.lastPrice > 0) {
      let diffBadge = '';
      if (match.prevPrice > 0 && match.prevPrice !== match.lastPrice) {
        const pct = Math.round(((match.lastPrice - match.prevPrice) / match.prevPrice) * 100);
        if (pct !== 0) {
          diffBadge = ` (${pct > 0 ? '▲ +' : '▼ '}${pct}%)`;
        }
      }
      suggestionBox.classList.remove('hidden');
      suggestionBox.innerHTML = `
        <button type="button" id="apply-suggested-price" class="badge badge-green" style="border: 1px solid var(--primary); cursor: pointer; padding: 6px 10px;">
          💡 ${escapeHtml(t('market.priceSuggestion'))} ${escapeHtml(formatMoney(match.lastPrice, list.currency))}${escapeHtml(diffBadge)}
        </button>
      `;
      document.getElementById('apply-suggested-price').addEventListener('click', () => {
        priceInput.value = String(match.lastPrice);
        if (match.category) catSelect.value = match.category;
        refreshSubtotal();
      });
    } else {
      suggestionBox.classList.add('hidden');
      suggestionBox.innerHTML = '';
    }
  });

  document.getElementById('prod-cancel').addEventListener('click', closeModal);

  document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) return;

    const quantity = parseQuantityInput(qtyInput.value) || 1;
    const unit = document.getElementById('prod-unit').value || 'un';
    const unitPrice = parseNumericInput(priceInput.value, list.currency);
    const category = catSelect.value;

    const record = {
      id: existingItem?.id || createId(),
      listId: list.id,
      name,
      category,
      quantity,
      unit,
      unitPrice,
      inCart: existingItem?.inCart || false,
      createdAt: existingItem?.createdAt || Date.now()
    };

    await putRecord('products', record);

    // Guardar en historial de precios por moneda si tiene valor
    if (unitPrice > 0) {
      const historyKey = `${name.toLowerCase()}::${list.currency}`;
      const existingHistory = historyMap.get(historyKey);
      const prevPrice = existingHistory && existingHistory.lastPrice !== unitPrice
        ? existingHistory.lastPrice
        : (existingHistory?.prevPrice ?? null);

      await putRecord('price_history', {
        nameKey: historyKey,
        name,
        category,
        lastPrice: unitPrice,
        prevPrice,
        currency: list.currency,
        updatedAt: Date.now()
      });
    }

    await touchList(list);
    closeModal();
    onSaved();
  });
}

async function deleteShoppingList(listId) {
  const allReminders = await getAll('reminders');
  for (const rem of allReminders) {
    if (rem.linkedShoppingListId === listId) {
      rem.linkedShoppingListId = null;
      await putRecord('reminders', rem);
    }
  }
  await deleteByIndex('products', 'listId', listId);
  await deleteRecord('shopping_lists', listId);
}

function openTransferListsModal(lists, productsByList, onImported) {
  const defaultId = (lists.find((l) => !l.isArchived) || lists[0])?.id || null;
  let activeTab = lists.length > 0 ? 'export' : 'import';
  let currentShareUrl = '';
  let selectedIds = new Set(defaultId ? [defaultId] : []);

  const html = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <div class="transfer-tabs" role="tablist">
        <button type="button" id="tab-transfer-export" class="btn btn-sm ${activeTab === 'export' ? 'btn-primary' : 'btn-ghost'}" role="tab" aria-selected="${activeTab === 'export' ? 'true' : 'false'}">
          ${renderIcon('export', 'sm')} <span>${escapeHtml(t('market.transferTabExport'))}</span>
        </button>
        <button type="button" id="tab-transfer-import" class="btn btn-sm ${activeTab === 'import' ? 'btn-primary' : 'btn-ghost'}" role="tab" aria-selected="${activeTab === 'import' ? 'true' : 'false'}">
          ${renderIcon('import', 'sm')} <span>${escapeHtml(t('market.transferTabImport'))}</span>
        </button>
      </div>

      <div id="panel-transfer-export" class="${activeTab === 'export' ? '' : 'hidden'}" style="display: flex; flex-direction: column; gap: 12px;">
        ${lists.length === 0 ? `
          <div class="card" style="background-color: var(--surface-subtle); text-align: center; color: var(--text-muted); font-weight: 600;">
            ${escapeHtml(t('market.noListsToExport'))}
          </div>
        ` : `
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px;">
              <span style="font-size: 0.9rem; font-weight: 800;">${escapeHtml(t('market.selectListsExport'))}</span>
              <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 0.85rem; font-weight: 700; cursor: pointer;">
                <input id="transfer-select-all" type="checkbox" ${selectedIds.size === lists.length ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: var(--primary);" />
                ${escapeHtml(t('market.selectAllLists'))}
              </label>
            </div>
            <div class="transfer-list-picker">
              ${lists.map((l) => `
                <label class="switch-row" style="padding: 8px 10px; border-radius: 10px; background: var(--surface-subtle); border: 1px solid var(--border);">
                  <span class="inline-with-icon" style="font-weight: 700; font-size: 0.9rem;">${l.isArchived ? '📦' : renderIcon('market', 'sm')} <span>${escapeHtml(l.title)}</span> <span style="color: var(--text-muted); font-weight: 600;">(${(productsByList.get(l.id) || []).length})</span></span>
                  <input type="checkbox" data-export-check="${escapeHtml(l.id)}" ${selectedIds.has(l.id) ? 'checked' : ''} />
                </label>
              `).join('')}
            </div>
          </div>

          <div id="transfer-export-preview" class="card" style="background-color: var(--surface-subtle); text-align: center;"></div>

          <div style="display: flex; flex-direction: column; gap: 8px;">
            <button type="button" id="btn-export-share-link" class="btn btn-primary" style="width: 100%;">
              ${renderIcon('shareQr', 'sm')} <span>${escapeHtml(t('market.exportLinkBtn'))}</span>
            </button>
            <button type="button" id="btn-export-download-file" class="btn btn-ghost" style="width: 100%;">
              ${renderIcon('export', 'sm')} <span>${escapeHtml(t('market.exportFileBtn'))}</span>
            </button>
          </div>
        `}
      </div>

      <div id="panel-transfer-import" class="${activeTab === 'import' ? '' : 'hidden'}" style="display: flex; flex-direction: column; gap: 14px;">
        <form id="import-link-form">
          <div class="field" style="margin-bottom: 10px;">
            <label for="import-link-input">${escapeHtml(t('market.importLinkLabel'))}</label>
            <input id="import-link-input" class="input" type="text"
              placeholder="${escapeHtml(t('market.importLinkPlaceholder'))}" />
          </div>
          <button type="submit" id="btn-import-from-link" class="btn btn-primary" style="width: 100%;">
            ${renderIcon('import', 'sm')} <span>${escapeHtml(t('market.importLinkBtn'))}</span>
          </button>
        </form>

        <div style="border-top: 1px solid var(--border); padding-top: 14px;">
          <div class="field" style="margin-bottom: 10px;">
            <label>${escapeHtml(t('market.importFileLabel'))}</label>
          </div>
          <button type="button" id="btn-import-from-file" class="btn btn-ghost" style="width: 100%;">
            ${renderIcon('import', 'sm')} <span>${escapeHtml(t('market.importFileBtn'))}</span>
          </button>
          <input id="import-list-file" type="file" accept=".json,application/json" class="hidden" />
        </div>
      </div>
    </div>
  `;

  openModal(t('market.transferModalTitle'), html, { icon: 'shareQr' });

  const tabExport = document.getElementById('tab-transfer-export');
  const tabImport = document.getElementById('tab-transfer-import');
  const panelExport = document.getElementById('panel-transfer-export');
  const panelImport = document.getElementById('panel-transfer-import');

  const setTab = (tab) => {
    activeTab = tab;
    const isExp = tab === 'export';
    tabExport.className = `btn btn-sm ${isExp ? 'btn-primary' : 'btn-ghost'}`;
    tabImport.className = `btn btn-sm ${!isExp ? 'btn-primary' : 'btn-ghost'}`;
    tabExport.setAttribute('aria-selected', isExp ? 'true' : 'false');
    tabImport.setAttribute('aria-selected', !isExp ? 'true' : 'false');
    panelExport.classList.toggle('hidden', !isExp);
    panelImport.classList.toggle('hidden', isExp);
  };

  tabExport.addEventListener('click', () => setTab('export'));
  tabImport.addEventListener('click', () => setTab('import'));

  const getSelectedEntries = () =>
    lists
      .filter((l) => selectedIds.has(l.id))
      .map((l) => ({ list: l, items: productsByList.get(l.id) || [] }));

  let previewSeq = 0;
  const refreshExportPreview = async () => {
    const previewBox = document.getElementById('transfer-export-preview');
    const shareBtn = document.getElementById('btn-export-share-link');
    const fileBtn = document.getElementById('btn-export-download-file');
    if (!previewBox) return;

    const entries = getSelectedEntries();
    if (entries.length === 0) {
      currentShareUrl = '';
      previewBox.innerHTML = `<span style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(t('market.noListsSelected'))}</span>`;
      if (shareBtn) shareBtn.disabled = true;
      if (fileBtn) fileBtn.disabled = true;
      return;
    }

    if (shareBtn) shareBtn.disabled = false;
    if (fileBtn) fileBtn.disabled = false;

    const seq = ++previewSeq;
    const token = await encodeListsToShareLink(entries);
    if (seq !== previewSeq) return;
    currentShareUrl = `${window.location.origin}${window.location.pathname}#import/${token}`;
    const qrSvg = generateQrSvg(currentShareUrl, t('market.exportQrAria'));

    if (qrSvg) {
      previewBox.innerHTML = `
        <div class="inline-with-icon" style="justify-content: center; font-weight: 800; font-size: 0.9rem; margin-bottom: 10px;">
          ${renderIcon('shareQr', 'sm')} <span>${escapeHtml(t('market.exportQrTitle'))}</span>
        </div>
        ${qrSvg}
        <p style="margin: 10px 0 0; font-size: 0.82rem; color: var(--text-muted);">
          ${escapeHtml(t('market.exportQrHint'))}
        </p>
      `;
    } else {
      previewBox.innerHTML = `<span style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(t('market.qrTooLargeHint'))}</span>`;
    }
  };

  if (lists.length > 0) {
    const selectAllChk = document.getElementById('transfer-select-all');
    const itemChks = [...document.querySelectorAll('[data-export-check]')];

    selectAllChk?.addEventListener('change', () => {
      selectedIds = new Set(selectAllChk.checked ? lists.map((l) => l.id) : []);
      for (const chk of itemChks) chk.checked = selectAllChk.checked;
      refreshExportPreview();
    });

    for (const chk of itemChks) {
      chk.addEventListener('change', () => {
        const id = chk.getAttribute('data-export-check');
        if (chk.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        if (selectAllChk) selectAllChk.checked = selectedIds.size === lists.length;
        refreshExportPreview();
      });
    }

    document.getElementById('btn-export-share-link')?.addEventListener('click', async () => {
      const entries = getSelectedEntries();
      if (entries.length === 0 || !currentShareUrl) return;
      const titleText = entries.length === 1 ? entries[0].list.title : `${entries.length} ${t('market.listsCount')}`;
      const done = await shareOrCopy({
        title: titleText,
        text: titleText,
        url: currentShareUrl,
        successToast: t('market.linkCopiedToast'),
        fallbackTitle: t('market.exportLinkBtn')
      });
      if (done) closeModal();
    });

    document.getElementById('btn-export-download-file')?.addEventListener('click', () => {
      const entries = getSelectedEntries();
      if (entries.length === 0) return;
      const payload = buildListsBundleExportPayload(entries);
      let fileName;
      if (entries.length === 1) {
        const slug = String(entries[0].list.title || 'lista')
          .toLowerCase()
          .replace(/[^a-z0-9]+/gi, '-')
          .replace(/^-|-$/g, '') || 'lista';
        fileName = `${slug}.anotado.json`;
      } else {
        fileName = `anotado-listas-${toLocalDateInputValue()}.anotado.json`;
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast(t('market.fileExportedToast'));
      closeModal();
    });

    refreshExportPreview();
  }

  const finishImport = (created) => {
    closeModal();
    showToast(created.length === 1
      ? t('market.importSuccessToast')
      : `${created.length} ${t('market.importMultiSuccessToast')}`);
    onImported(created);
  };

  document.getElementById('import-link-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = document.getElementById('import-link-input').value.trim();
    if (!val) return;
    try {
      const parsedEntries = await decodeSharePayloads(val);
      const created = await importShoppingLists(parsedEntries);
      finishImport(created);
    } catch {
      showToast(t('market.importErrorToast'));
    }
  });

  const fileInput = document.getElementById('import-list-file');
  document.getElementById('btn-import-from-file').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsedEntries = parseListsImportPayload(JSON.parse(await file.text()));
      const created = await importShoppingLists(parsedEntries);
      finishImport(created);
    } catch {
      showToast(t('market.importErrorToast'));
    } finally {
      e.target.value = '';
    }
  });
}

/**
 * Pantalla intermedia: Administrador de Listas de Compras (CRUD completo de listas).
 */
async function renderListsManager(container, stickyBar, { navigate }) {
  lastRenderedListId = null;
  stickyBar.classList.add('hidden');
  stickyBar.innerHTML = '';

  const [lists, allProducts] = await Promise.all([
    getAll('shopping_lists'),
    getAll('products')
  ]);

  const sorted = [...lists].sort((a, b) => {
    if (Boolean(a.isArchived) !== Boolean(b.isArchived)) return a.isArchived ? 1 : -1;
    return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
  });

  const productsByList = new Map();
  for (const p of allProducts) {
    if (!productsByList.has(p.listId)) productsByList.set(p.listId, []);
    productsByList.get(p.listId).push(p);
  }

  container.innerHTML = `
    <section>
      <div class="toolbar">
        <div>
          <h1 class="heading-with-icon" style="margin: 0; font-size: 1.4rem; font-weight: 900;">${renderIcon('market', 'md')} <span>${escapeHtml(t('market.myLists'))}</span></h1>
          <span style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(t('market.myListsSubtitle'))}</span>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" id="btn-mgr-new-list" class="btn btn-primary">
            + ${escapeHtml(t('market.newList'))}
          </button>
          <button type="button" id="btn-mgr-transfer" class="btn btn-ghost">
            ${renderIcon('shareQr', 'sm')} <span>${escapeHtml(t('market.transferBtn'))}</span>
          </button>
          <button type="button" id="btn-mgr-reports" class="btn btn-ghost">
            ${renderIcon('reports', 'sm')} <span>${escapeHtml(t('market.reportsBtn'))}</span>
          </button>
        </div>
      </div>

      ${sorted.length === 0 ? `
        <div class="empty-state">
          <div style="margin-bottom: 10px;">${renderIcon('market', 'lg')}</div>
          <p style="margin: 0; font-weight: 600;">${escapeHtml(t('market.emptyListsManager'))}</p>
        </div>
      ` : `
        <div style="display: flex; flex-direction: column; gap: 12px;">
          ${sorted.map((list) => {
            const items = productsByList.get(list.id) || [];
            const totals = calculateListTotals(items, list.budgetLimit, list.currency);
            const spentValue = list.isArchived
              ? (list.completedSummary?.totalSpent ?? (totals.inCartCount > 0 ? totals.totalInCart : totals.totalEstimated))
              : totals.totalEstimated;
            const purchasedDateText = list.isArchived ? formatPurchaseDateLabel(list) : '';
            return `
              <article class="card" style="${list.isArchived ? 'opacity: 0.78;' : ''}">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <span class="badge badge-green" style="font-family: monospace;">${escapeHtml(list.currency)}</span>
                    ${list.isArchived ? `<span class="badge badge-amber">📦 ${escapeHtml(t('market.archivedBadge'))}${purchasedDateText ? ` · ${escapeHtml(purchasedDateText)}` : ''}</span>` : ''}
                  </div>
                  <span style="font-size: 0.85rem; font-weight: 700; color: var(--text-muted);">
                    ${items.length} ${escapeHtml(t('home.itemsOnList'))}
                  </span>
                </div>

                <h3 style="margin: 10px 0 6px; font-size: 1.15rem; font-weight: 800;">
                  ${escapeHtml(list.title)}
                </h3>

                <div style="display: flex; gap: 16px; flex-wrap: wrap; font-size: 0.9rem; margin-bottom: 14px;">
                  <span>
                    <span style="color: var(--text-muted);">${escapeHtml(list.isArchived ? t('market.spentLabel') : t('market.totalProjected'))}:</span>
                    <strong class="mono-num" style="color: var(--primary);">${escapeHtml(formatMoney(spentValue, list.currency))}</strong>
                  </span>
                  ${totals.hasBudget ? `
                    <span>
                      <span style="color: var(--text-muted);">${escapeHtml(t('market.budgetLabel'))}:</span>
                      <strong class="mono-num">${escapeHtml(formatMoney(list.budgetLimit, list.currency))}</strong>
                    </span>
                  ` : ''}
                </div>

                <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: space-between; align-items: center;">
                  <button type="button" class="btn btn-sm btn-primary" data-open-market-list="${escapeHtml(list.id)}">
                    ${escapeHtml(t('market.openList'))} ➔
                  </button>
                  <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <button type="button" class="btn btn-sm btn-ghost" data-edit-market-list="${escapeHtml(list.id)}">
                      ✏️ ${escapeHtml(t('app.edit'))}
                    </button>
                    <button type="button" class="btn btn-sm btn-ghost" data-del-market-list="${escapeHtml(list.id)}" style="color: var(--danger);">
                      🗑️ ${escapeHtml(t('app.delete'))}
                    </button>
                  </div>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `}
    </section>
  `;

  document.getElementById('btn-mgr-new-list').addEventListener('click', () => {
    openListModal(null, (created) => {
      navigate('market', { listId: created.id });
    });
  });

  document.getElementById('btn-mgr-transfer').addEventListener('click', () => {
    openTransferListsModal(sorted, productsByList, (created) => {
      if (created.length === 1) {
        navigate('market', { listId: created[0].id });
      } else {
        renderListsManager(container, stickyBar, { navigate });
      }
    });
  });

  document.getElementById('btn-mgr-reports').addEventListener('click', () => {
    navigate('reports');
  });

  container.querySelectorAll('[data-open-market-list]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate('market', { listId: btn.getAttribute('data-open-market-list') });
    });
  });

  container.querySelectorAll('[data-edit-market-list]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const list = lists.find((l) => l.id === btn.getAttribute('data-edit-market-list'));
      if (list) openListModal(list, () => renderListsManager(container, stickyBar, { navigate }));
    });
  });

  container.querySelectorAll('[data-del-market-list]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-market-list');
      const confirmed = await confirmModal({
        title: t('app.delete'),
        message: t('market.confirmDeleteList'),
        confirmLabel: t('app.delete'),
        cancelLabel: t('app.cancel')
      });
      if (!confirmed) return;
      await deleteShoppingList(id);
      renderListsManager(container, stickyBar, { navigate });
    });
  });
}

/**
 * Renderiza el Administrador de Listas (si no hay listId) o el Modo Góndola de una lista específica.
 */
export async function renderMarket(container, stickyBar, { navigate, params = {} } = {}) {
  if (!params.listId) {
    await renderListsManager(container, stickyBar, { navigate });
    return;
  }

  let lists = await getAll('shopping_lists');
  lists.sort((a, b) => {
    if (Boolean(a.isArchived) !== Boolean(b.isArchived)) return a.isArchived ? 1 : -1;
    return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
  });

  const activeList = lists.find((l) => l.id === params.listId);
  if (!activeList) {
    await renderListsManager(container, stickyBar, { navigate });
    return;
  }

  const existingPrefs = (await getById('settings', 'user_prefs')) || { id: 'user_prefs' };
  if (existingPrefs.lastOpenedListId !== activeList.id) {
    await putRecord('settings', { ...existingPrefs, id: 'user_prefs', lastOpenedListId: activeList.id });
  }
  const allItems = await getByIndex('products', 'listId', activeList.id);

  if (activeList.id !== lastRenderedListId) {
    selectedCategory = 'ALL';
    lastRenderedListId = activeList.id;
  } else if (selectedCategory !== 'ALL' && !allItems.some((it) => it.category === selectedCategory)) {
    selectedCategory = 'ALL';
  }

  // Ordenar: pendientes primero, en el carro al final
  const sortedItems = [...allItems].sort((a, b) => {
    if (a.inCart !== b.inCart) return a.inCart ? 1 : -1;
    return a.createdAt - b.createdAt;
  });

  const visibleItems = selectedCategory === 'ALL'
    ? sortedItems
    : sortedItems.filter((it) => it.category === selectedCategory);

  const totals = calculateListTotals(allItems, activeList.budgetLimit, activeList.currency);

  container.innerHTML = `
    <section>
      <h1 class="visually-hidden">${escapeHtml(activeList.title)}</h1>

      ${activeList.isArchived ? `
        <div class="card" style="margin-bottom: 12px; background-color: var(--amber-soft); color: var(--amber-soft-text); border-color: var(--amber); font-size: 0.9rem; font-weight: 700;">
          📦 ${escapeHtml(t('market.archivedBadge'))} — ${escapeHtml(activeList.title)}${formatPurchaseDateLabel(activeList) ? ` · 📅 ${escapeHtml(t('market.purchasedOn'))} ${escapeHtml(formatPurchaseDateLabel(activeList))}` : ''}
        </div>
      ` : ''}

      <!-- Acciones de la Lista -->
      <div class="toolbar">
        <div style="display: flex; gap: 8px; flex-wrap: wrap; width: 100%;">
          <button type="button" id="btn-back-to-lists" class="btn btn-sm btn-ghost">◀ ${escapeHtml(t('market.backToLists'))}</button>
          <button type="button" id="btn-add-product" class="btn btn-sm btn-primary">+ ${escapeHtml(t('market.addItem'))}</button>
          <button type="button" id="btn-archive-list" class="btn btn-sm btn-ghost">
            ${activeList.isArchived ? `↩️ ${escapeHtml(t('market.reopenList'))}` : `✓ ${escapeHtml(t('market.finishShopping'))}`}
          </button>
          ${totals.inCartCount > 0 ? `
            <button type="button" id="btn-clear-cart" class="btn btn-sm btn-ghost" style="color: var(--danger);">🗑️ ${escapeHtml(t('market.clearCart'))}</button>
          ` : ''}
          <button type="button" id="btn-share-list" class="btn btn-sm btn-ghost">${renderIcon('shareQr', 'sm')} <span>${escapeHtml(t('market.shareBtn'))}</span></button>
        </div>
      </div>

      <!-- Chips de Categoría -->
      <div class="chip-row" role="group" aria-label="${escapeHtml(t('market.category'))}">
        <button type="button" class="chip ${selectedCategory === 'ALL' ? 'active' : ''}" data-cat="ALL" aria-pressed="${selectedCategory === 'ALL' ? 'true' : 'false'}">
          ${escapeHtml(t('app.all'))} (${allItems.length})
        </button>
        ${CATEGORY_KEYS.map((key) => {
          const count = allItems.filter((it) => it.category === key).length;
          if (count === 0) return '';
          const catIcon = getMarketCategoryIconName(key);
          return `
            <button type="button" class="chip ${selectedCategory === key ? 'active' : ''}" data-cat="${key}" aria-pressed="${selectedCategory === key ? 'true' : 'false'}">
              ${catIcon ? renderIcon(catIcon, 'sm') : ''}<span>${escapeHtml(t('market.categories.' + key))} (${count})</span>
            </button>
          `;
        }).join('')}
      </div>

      <!-- Lista de Productos -->
      ${visibleItems.length === 0 ? `
        <div class="empty-state">
          <div style="margin-bottom: 10px;">${renderIcon('market', 'lg')}</div>
          <p style="margin: 0; font-weight: 600;">${escapeHtml(t('market.emptyList'))}</p>
        </div>
      ` : `
        <div class="product-list">
          ${visibleItems.map((item) => {
            const subtotal = (item.quantity || 0) * (item.unitPrice || 0);
            const itemCat = item.category || 'Otros';
            const itemCatIcon = getMarketCategoryIconName(itemCat);
            return `
              <div class="product-row ${item.inCart ? 'in-cart' : ''}">
                <button type="button" class="check-circle ${item.inCart ? 'checked' : ''}"
                  data-toggle-cart="${escapeHtml(item.id)}"
                  aria-pressed="${item.inCart ? 'true' : 'false'}"
                  aria-label="${escapeHtml(item.name)}">
                  ${item.inCart ? '✓' : ''}
                </button>

                <div class="product-info" role="button" tabindex="0" data-edit-prod="${escapeHtml(item.id)}" style="cursor: pointer;">
                  <div class="product-name">${escapeHtml(item.name)}</div>
                  <div class="product-sub">
                    <span>${escapeHtml(item.quantity)} ${escapeHtml(item.unit || 'un')} × ${escapeHtml(formatMoney(item.unitPrice, activeList.currency))}</span>
                    <span class="badge badge-green" style="font-size: 0.75rem; padding: 2px 8px;">
                      ${itemCatIcon ? renderIcon(itemCatIcon, 'sm') : ''}<span>${escapeHtml(t('market.categories.' + itemCat))}</span>
                    </span>
                  </div>
                </div>

                <div class="product-actions">
                  <div class="price-tag">${escapeHtml(formatMoney(subtotal, activeList.currency))}</div>
                  <div style="display: flex; align-items: center; gap: 6px;">
                    <button type="button" class="btn btn-sm btn-ghost btn-touch" data-qty-minus="${escapeHtml(item.id)}" aria-label="${escapeHtml(t('market.decreaseQty'))} ${escapeHtml(item.name)}">-</button>
                    <button type="button" class="btn btn-sm btn-ghost btn-touch" data-qty-plus="${escapeHtml(item.id)}" aria-label="${escapeHtml(t('market.increaseQty'))} ${escapeHtml(item.name)}">+</button>
                    <button type="button" class="btn btn-sm btn-ghost btn-touch" style="margin-left: 8px; color: var(--danger);" data-del-prod="${escapeHtml(item.id)}" aria-label="${escapeHtml(t('app.delete'))} ${escapeHtml(item.name)}">✕</button>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </section>
  `;

  // Barra Sticky Inferior con Totales y Presupuesto
  stickyBar.classList.remove('hidden');
  stickyBar.innerHTML = `
    <div class="sticky-inner">
      <div class="totals-row">
        <span style="font-size: 0.9rem; color: var(--text-muted); font-weight: 700;">
          ${escapeHtml(t('market.inCart'))} (${totals.inCartCount}/${totals.totalCount}):
        </span>
        <span class="mono-num" style="font-size: 1.25rem; color: var(--primary);">
          ${escapeHtml(formatMoney(totals.totalInCart, activeList.currency))}
        </span>
      </div>

      <div class="totals-row">
        <span style="font-size: 0.9rem; color: var(--text-muted); font-weight: 700;">
          ${escapeHtml(t('market.totalProjected'))}:
        </span>
        <span class="mono-num" style="font-size: 1.05rem;">
          ${escapeHtml(formatMoney(totals.totalEstimated, activeList.currency))}
        </span>
      </div>

      ${totals.hasBudget ? `
        <progress class="budget-progress ${totals.isExceeded ? 'exceeded' : ''}" max="100" value="${Math.round(totals.progressPct)}" aria-label="${escapeHtml(t('market.budgetLabel'))}"></progress>
        <div class="totals-row" style="font-size: 0.85rem;">
          <span style="font-weight: 800; color: ${totals.isExceeded ? 'var(--danger)' : 'var(--primary)'};">
            ${totals.isExceeded
              ? `⚠️ ${escapeHtml(t('market.budgetExceeded'))} ${escapeHtml(formatMoney(Math.abs(totals.budgetDiff), activeList.currency))}`
              : `✓ ${escapeHtml(t('market.budgetWithin'))} (${escapeHtml(t('market.budgetRemaining'))}: ${escapeHtml(formatMoney(totals.budgetDiff, activeList.currency))})`}
          </span>
          <span class="mono-num" style="color: var(--text-muted);">
            ${escapeHtml(t('app.maxLabel'))} ${escapeHtml(formatMoney(activeList.budgetLimit, activeList.currency))}
          </span>
        </div>
      ` : ''}
    </div>
  `;

  // Event Listeners
  const rerender = () => renderMarket(container, stickyBar, { navigate, params: { listId: activeList.id } });

  document.getElementById('btn-back-to-lists').addEventListener('click', () => {
    navigate('market');
  });

  document.getElementById('btn-archive-list').addEventListener('click', async () => {
    if (!activeList.isArchived) {
      openFinishPurchaseModal(activeList, allItems, rerender);
      return;
    }
    activeList.isArchived = false;
    activeList.completedAt = null;
    activeList.completedDate = null;
    activeList.completedSummary = null;
    activeList.updatedAt = Date.now();
    await putRecord('shopping_lists', activeList);
    rerender();
  });

  const clearCartBtn = document.getElementById('btn-clear-cart');
  if (clearCartBtn) {
    clearCartBtn.addEventListener('click', async () => {
      const confirmed = await confirmModal({
        title: t('market.clearCart'),
        message: t('market.confirmClearCart'),
        confirmLabel: t('app.delete'),
        cancelLabel: t('app.cancel')
      });
      if (!confirmed) return;
      for (const it of allItems) {
        if (it.inCart) await deleteRecord('products', it.id);
      }
      await touchList(activeList);
      showToast(t('market.cartCleared'));
      rerender();
    });
  }

  document.getElementById('btn-add-product').addEventListener('click', () => {
    openProductModal(activeList, null, rerender);
  });

  document.getElementById('btn-share-list').addEventListener('click', async () => {
    const text = formatListForShare(activeList, allItems);
    await shareOrCopy({
      title: activeList.title,
      text,
      successToast: t('market.copiedToast'),
      fallbackTitle: t('market.shareBtn')
    });
  });

  container.querySelectorAll('[data-cat]').forEach((chip) => {
    chip.addEventListener('click', () => {
      selectedCategory = chip.getAttribute('data-cat');
      rerender();
    });
  });

  container.querySelectorAll('[data-toggle-cart]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-toggle-cart');
      const item = allItems.find((it) => it.id === id);
      if (!item) return;
      item.inCart = !item.inCart;
      await putRecord('products', item);
      await touchList(activeList);
      rerender();
    });
  });

  container.querySelectorAll('[data-edit-prod]').forEach((el) => {
    const openEdit = () => {
      const item = allItems.find((it) => it.id === el.getAttribute('data-edit-prod'));
      if (item) openProductModal(activeList, item, rerender);
    };
    el.addEventListener('click', openEdit);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openEdit();
      }
    });
  });

  container.querySelectorAll('[data-qty-plus]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = allItems.find((it) => it.id === btn.getAttribute('data-qty-plus'));
      if (!item) return;
      const cfg = UNIT_STEPS[item.unit || 'un'] || UNIT_STEPS.un;
      item.quantity = Number((item.quantity + cfg.step).toFixed(2));
      await putRecord('products', item);
      await touchList(activeList);
      rerender();
    });
  });

  container.querySelectorAll('[data-qty-minus]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = allItems.find((it) => it.id === btn.getAttribute('data-qty-minus'));
      if (!item) return;
      const cfg = UNIT_STEPS[item.unit || 'un'] || UNIT_STEPS.un;
      item.quantity = Math.max(cfg.min, Number((item.quantity - cfg.step).toFixed(2)));
      await putRecord('products', item);
      await touchList(activeList);
      rerender();
    });
  });

  container.querySelectorAll('[data-del-prod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-prod');
      const deletedCopy = allItems.find((it) => it.id === id);
      if (!deletedCopy) return;
      await deleteRecord('products', id);
      await touchList(activeList);
      rerender();
      showToast(`${t('app.itemDeleted')}: ${deletedCopy.name}`, {
        durationMs: 5000,
        actionLabel: t('app.undo'),
        onAction: async () => {
          await putRecord('products', deletedCopy);
          await touchList(activeList);
          rerender();
        }
      });
    });
  });
}
