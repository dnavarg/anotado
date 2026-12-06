/**
 * Módulo 5: Reportes de Compras
 * Analiza lo gastado vs. presupuestado por año y mes, y desglosa lo comprado por categoría.
 */

import { getAll } from '../core/db.js';
import { t } from '../core/i18n.js';
import { CURRENCIES, formatMoney, getDefaultCurrency } from '../core/currency.js';
import { closeModal, escapeHtml, openModal, showToast } from '../core/ui.js';
import { getMarketCategoryIconName, renderIcon } from '../core/icons.js';
import {
  buildCompletedSummary,
  parseLocalDateToNoonMs,
  shareOrCopy,
  toLocalDateInputValue
} from './market.js';

let selectedYear = null;
let selectedMonth = 'ALL';
let selectedCurrency = null;

/**
 * Normaliza una lista archivada en un registro de compra con fecha y resumen por categoría.
 */
export function resolvePurchaseRecord(list, listItems = []) {
  let year;
  let month;
  let dateStr;
  let timestamp;

  const dateMatch = String(list.completedDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateMatch) {
    year = Number(dateMatch[1]);
    month = Number(dateMatch[2]);
    dateStr = list.completedDate;
    timestamp = list.completedAt || parseLocalDateToNoonMs(dateStr);
  } else {
    timestamp = list.completedAt || list.updatedAt || list.createdAt || Date.now();
    const d = new Date(timestamp);
    year = d.getFullYear();
    month = d.getMonth() + 1;
    dateStr = toLocalDateInputValue(timestamp);
  }

  const currency = CURRENCIES[list.currency] ? list.currency : getDefaultCurrency();
  const summary = list.completedSummary && list.completedSummary.byCategory
    ? list.completedSummary
    : buildCompletedSummary(listItems, list.budgetLimit, currency, true);

  return {
    id: list.id,
    title: list.title,
    currency,
    year,
    month,
    dateStr,
    timestamp,
    totalSpent: Number(summary.totalSpent) || 0,
    budgetLimit: Number(summary.budgetLimit ?? list.budgetLimit) || 0,
    boughtCount: Number(summary.boughtCount) || 0,
    totalItemsCount: Number(summary.totalItemsCount) || listItems.length,
    byCategory: summary.byCategory || {}
  };
}

/**
 * Agrega compras cerradas por año, mes, moneda y categoría usando aritmética entera.
 */
export function buildPurchaseReport(lists, allProducts, { year = null, month = 'ALL', currency = null } = {}) {
  const archivedLists = (lists || []).filter((l) => l && l.isArchived);

  const productsByList = new Map();
  for (const p of (allProducts || [])) {
    if (!productsByList.has(p.listId)) productsByList.set(p.listId, []);
    productsByList.get(p.listId).push(p);
  }

  const allPurchases = archivedLists.map((list) =>
    resolvePurchaseRecord(list, productsByList.get(list.id) || [])
  );

  const availableCurrencies = [...new Set(allPurchases.map((p) => p.currency))].sort();
  const activeCurrency = currency && availableCurrencies.includes(currency)
    ? currency
    : (availableCurrencies.includes(getDefaultCurrency())
      ? getDefaultCurrency()
      : (availableCurrencies[0] || getDefaultCurrency()));

  const currencyPurchases = allPurchases.filter((p) => p.currency === activeCurrency);
  const availableYears = [...new Set(currencyPurchases.map((p) => p.year))].sort((a, b) => b - a);

  const reqYear = year != null && year !== '' ? Number(year) : null;
  const activeYear = reqYear && availableYears.includes(reqYear)
    ? reqYear
    : (availableYears[0] || new Date().getFullYear());

  const yearPurchases = currencyPurchases.filter((p) => p.year === activeYear);
  const decimals = CURRENCIES[activeCurrency]?.decimals ?? 2;
  const factor = Math.pow(10, decimals);

  // Comparativo mensual para todo el año seleccionado
  const monthMap = new Map();
  for (const p of yearPurchases) {
    const entry = monthMap.get(p.month) || { month: p.month, spentMinor: 0, budgetMinor: 0, tripsCount: 0 };
    entry.spentMinor += Math.round(p.totalSpent * factor);
    entry.budgetMinor += Math.round(p.budgetLimit * factor);
    entry.tripsCount += 1;
    monthMap.set(p.month, entry);
  }

  const sortedMonths = [...monthMap.values()].sort((a, b) => a.month - b.month);
  const maxMonthSpentMinor = sortedMonths.reduce((max, m) => Math.max(max, m.spentMinor), 0);

  const monthlyRows = sortedMonths.map((m, idx) => {
    const prev = idx > 0 ? sortedMonths[idx - 1] : null;
    const spent = m.spentMinor / factor;
    const budgeted = m.budgetMinor / factor;
    const hasBudget = m.budgetMinor > 0;
    const diff = (m.budgetMinor - m.spentMinor) / factor;
    const isExceeded = hasBudget && m.spentMinor > m.budgetMinor;
    const progressPct = hasBudget ? Math.min(100, (m.spentMinor / m.budgetMinor) * 100) : 0;
    const shareOfMaxPct = maxMonthSpentMinor > 0 ? Math.round((m.spentMinor / maxMonthSpentMinor) * 100) : 0;
    const deltaFromPrevPct = prev && prev.spentMinor > 0
      ? Math.round(((m.spentMinor - prev.spentMinor) / prev.spentMinor) * 100)
      : null;
    return {
      month: m.month,
      spent,
      budgeted,
      hasBudget,
      diff,
      isExceeded,
      progressPct,
      shareOfMaxPct,
      deltaFromPrevPct,
      tripsCount: m.tripsCount
    };
  });

  // Resumen anual completo del año seleccionado (independiente del filtro mensual)
  const yearSpentMinor = sortedMonths.reduce((s, m) => s + m.spentMinor, 0);
  const yearBudgetMinor = sortedMonths.reduce((s, m) => s + m.budgetMinor, 0);
  const yearCatAccum = new Map();
  for (const p of yearPurchases) {
    for (const [cat, info] of Object.entries(p.byCategory || {})) {
      const prev = yearCatAccum.get(cat) || { minor: 0, count: 0 };
      prev.minor += Math.round((Number(info.spent) || 0) * factor);
      prev.count += Number(info.count) || 0;
      yearCatAccum.set(cat, prev);
    }
  }
  const yearCategories = [...yearCatAccum.entries()]
    .map(([category, val]) => ({
      category,
      spent: val.minor / factor,
      count: val.count,
      pct: yearSpentMinor > 0 ? Math.round((val.minor / yearSpentMinor) * 100) : 0
    }))
    .sort((a, b) => b.spent - a.spent);

  const highestRow = monthlyRows.length > 0
    ? monthlyRows.reduce((best, r) => (r.spent > best.spent ? r : best), monthlyRows[0])
    : null;
  const lowestRow = monthlyRows.length > 1
    ? monthlyRows.reduce((best, r) => (r.spent < best.spent ? r : best), monthlyRows[0])
    : null;

  const annualSummary = {
    year: activeYear,
    currency: activeCurrency,
    activeMonthsCount: monthlyRows.length,
    tripsCount: yearPurchases.length,
    totalSpent: yearSpentMinor / factor,
    totalBudgeted: yearBudgetMinor / factor,
    hasBudget: yearBudgetMinor > 0,
    budgetDiff: (yearBudgetMinor - yearSpentMinor) / factor,
    isExceeded: yearBudgetMinor > 0 && yearSpentMinor > yearBudgetMinor,
    avgMonthlySpent: monthlyRows.length > 0 ? Math.round(yearSpentMinor / monthlyRows.length) / factor : 0,
    highestMonth: highestRow ? { month: highestRow.month, spent: highestRow.spent } : null,
    lowestMonth: lowestRow ? { month: lowestRow.month, spent: lowestRow.spent } : null,
    monthlyRows,
    categories: yearCategories
  };

  const activeMonth = month !== 'ALL' && month != null && month !== '' ? Number(month) : 'ALL';
  const filteredPurchases = activeMonth === 'ALL'
    ? yearPurchases
    : yearPurchases.filter((p) => p.month === activeMonth);

  let totalSpentMinor = 0;
  let totalBudgetMinor = 0;
  const catAccum = new Map();

  for (const p of filteredPurchases) {
    totalSpentMinor += Math.round(p.totalSpent * factor);
    totalBudgetMinor += Math.round(p.budgetLimit * factor);

    for (const [cat, info] of Object.entries(p.byCategory || {})) {
      const prev = catAccum.get(cat) || { minor: 0, count: 0 };
      prev.minor += Math.round((Number(info.spent) || 0) * factor);
      prev.count += Number(info.count) || 0;
      catAccum.set(cat, prev);
    }
  }

  const totalSpent = totalSpentMinor / factor;
  const totalBudgeted = totalBudgetMinor / factor;
  const hasBudget = totalBudgetMinor > 0;
  const budgetDiff = (totalBudgetMinor - totalSpentMinor) / factor;
  const isExceeded = hasBudget && totalSpentMinor > totalBudgetMinor;
  const progressPct = hasBudget ? Math.min(100, (totalSpentMinor / totalBudgetMinor) * 100) : 0;

  const categories = [...catAccum.entries()]
    .map(([category, val]) => ({
      category,
      spent: val.minor / factor,
      count: val.count,
      pct: totalSpentMinor > 0 ? Math.round((val.minor / totalSpentMinor) * 100) : 0
    }))
    .sort((a, b) => b.spent - a.spent);

  const purchases = [...filteredPurchases].sort((a, b) => b.timestamp - a.timestamp);

  return {
    totalArchivedCount: archivedLists.length,
    currency: activeCurrency,
    availableCurrencies,
    year: activeYear,
    availableYears,
    month: activeMonth,
    tripsCount: purchases.length,
    totalSpent,
    totalBudgeted,
    hasBudget,
    budgetDiff,
    isExceeded,
    progressPct,
    monthlyRows,
    annualSummary,
    categories,
    purchases
  };
}

function getMonthName(monthNum, locale) {
  const raw = new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2026, monthNum - 1, 1));
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function formatDeltaBadgeText(delta) {
  if (delta == null || delta === 0) return '';
  return delta > 0 ? `▲ +${delta}%` : `▼ ${delta}%`;
}

/**
 * Formatea el resumen anual completo (comparativo mes a mes + categorías) para compartir o copiar.
 */
export function formatAnnualSummaryText(annualSummary, locale = t('app.localeCode')) {
  const lines = [
    `📊 *${t('reports.annualSummaryTitle')} ${annualSummary.year}*`,
    '',
    `*${t('reports.totalSpent')}:* ${formatMoney(annualSummary.totalSpent, annualSummary.currency)}`
  ];

  if (annualSummary.hasBudget) {
    lines.push(`*${t('reports.totalBudgeted')}:* ${formatMoney(annualSummary.totalBudgeted, annualSummary.currency)}`);
    const diffLabel = annualSummary.isExceeded ? t('reports.budgetOver') : t('reports.budgetSaved');
    lines.push(`*${diffLabel}:* ${formatMoney(Math.abs(annualSummary.budgetDiff), annualSummary.currency)}`);
  }

  if (annualSummary.activeMonthsCount > 0) {
    lines.push(`*${t('reports.avgMonthly')}:* ${formatMoney(annualSummary.avgMonthlySpent, annualSummary.currency)}`);
  }
  if (annualSummary.highestMonth) {
    lines.push(`*${t('reports.highestMonth')}:* ${getMonthName(annualSummary.highestMonth.month, locale)} (${formatMoney(annualSummary.highestMonth.spent, annualSummary.currency)})`);
  }
  if (annualSummary.lowestMonth) {
    lines.push(`*${t('reports.lowestMonth')}:* ${getMonthName(annualSummary.lowestMonth.month, locale)} (${formatMoney(annualSummary.lowestMonth.spent, annualSummary.currency)})`);
  }

  if (annualSummary.monthlyRows.length > 0) {
    lines.push('', `*${t('reports.monthlyBreakdown')}:*`);
    for (const row of annualSummary.monthlyRows) {
      const mName = getMonthName(row.month, locale);
      const budgetPart = row.hasBudget ? ` / ${formatMoney(row.budgeted, annualSummary.currency)}` : '';
      const deltaPart = row.deltaFromPrevPct != null && row.deltaFromPrevPct !== 0
        ? ` (${formatDeltaBadgeText(row.deltaFromPrevPct)} ${t('reports.vsPrevMonth')})`
        : '';
      lines.push(`• ${mName}: ${formatMoney(row.spent, annualSummary.currency)}${budgetPart}${deltaPart}`);
    }
  }

  if (annualSummary.categories.length > 0) {
    lines.push('', `*${t('reports.categoryBreakdown')}:*`);
    for (const c of annualSummary.categories) {
      lines.push(`• ${t('market.categories.' + c.category)}: ${formatMoney(c.spent, annualSummary.currency)} (${c.pct}%)`);
    }
  }

  return lines.join('\n');
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

/**
 * Genera una tabla CSV (UTF-8 con BOM) con el comparativo mensual del año seleccionado.
 */
export function formatAnnualSummaryCsv(annualSummary, locale = t('app.localeCode')) {
  const rows = [t('reports.csvHeader')];
  for (const row of annualSummary.monthlyRows) {
    rows.push([
      escapeCsvCell(getMonthName(row.month, locale)),
      row.tripsCount,
      row.spent,
      row.budgeted,
      row.diff,
      row.deltaFromPrevPct == null ? '' : `${row.deltaFromPrevPct}%`
    ].join(','));
  }
  return '\uFEFF' + rows.join('\r\n');
}

/**
 * Formatea un reporte en texto plano para compartir por WhatsApp / mensajería.
 */
export function formatReportForShare(report, periodLabel) {
  if (report.month === 'ALL' && report.annualSummary) {
    return formatAnnualSummaryText(report.annualSummary, t('app.localeCode'));
  }

  const lines = [
    `📊 *${t('reports.title')} (${periodLabel})*`,
    '',
    `*${t('reports.totalSpent')}:* ${formatMoney(report.totalSpent, report.currency)}`
  ];

  if (report.hasBudget) {
    lines.push(`*${t('reports.totalBudgeted')}:* ${formatMoney(report.totalBudgeted, report.currency)}`);
    const diffLabel = report.isExceeded ? t('reports.budgetOver') : t('reports.budgetSaved');
    lines.push(`*${diffLabel}:* ${formatMoney(Math.abs(report.budgetDiff), report.currency)}`);
  }

  if (report.categories.length > 0) {
    lines.push('', `*${t('reports.categoryBreakdown')}:*`);
    for (const c of report.categories) {
      lines.push(`• ${t('market.categories.' + c.category)}: ${formatMoney(c.spent, report.currency)} (${c.pct}%)`);
    }
  }

  return lines.join('\n');
}

function openAnnualSummaryModal(report, locale) {
  const annual = report.annualSummary;
  const html = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <div class="report-mini-stats" style="margin-bottom: 0;">
        <div class="report-mini-stat">
          <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('reports.totalSpent'))}</div>
          <div class="mono-num" style="font-size: 1.05rem; color: var(--primary); margin-top: 2px;">${escapeHtml(formatMoney(annual.totalSpent, annual.currency))}</div>
        </div>
        <div class="report-mini-stat">
          <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('reports.avgMonthly'))}</div>
          <div class="mono-num" style="font-size: 1.05rem; margin-top: 2px;">${escapeHtml(formatMoney(annual.avgMonthlySpent, annual.currency))}</div>
        </div>
        ${annual.highestMonth ? `
          <div class="report-mini-stat">
            <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('reports.highestMonth'))}</div>
            <div style="font-weight: 800; font-size: 0.9rem; margin-top: 2px;">${escapeHtml(getMonthName(annual.highestMonth.month, locale))}</div>
            <div class="mono-num" style="font-size: 0.85rem; color: var(--danger);">${escapeHtml(formatMoney(annual.highestMonth.spent, annual.currency))}</div>
          </div>
        ` : ''}
      </div>

      <div style="display: flex; flex-direction: column; gap: 8px; max-height: 260px; overflow-y: auto;">
        ${annual.monthlyRows.map((row) => {
          const deltaText = formatDeltaBadgeText(row.deltaFromPrevPct);
          return `
            <div class="report-mini-stat" style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
              <div>
                <div style="font-weight: 800;">${escapeHtml(getMonthName(row.month, locale))}</div>
                <div style="font-size: 0.78rem; color: var(--text-muted);">
                  ${row.tripsCount} ${escapeHtml(row.tripsCount === 1 ? t('reports.tripSingle') : t('reports.tripsCount'))}
                  ${deltaText ? ` · <span style="font-weight: 700; color: ${row.deltaFromPrevPct > 0 ? 'var(--danger)' : 'var(--primary)'};">${escapeHtml(deltaText)}</span>` : ''}
                </div>
              </div>
              <div style="text-align: right;">
                <div class="mono-num" style="color: ${row.isExceeded ? 'var(--danger)' : 'var(--primary)'};">${escapeHtml(formatMoney(row.spent, annual.currency))}</div>
                ${row.hasBudget ? `<div style="font-size: 0.75rem; color: var(--text-muted);">${escapeHtml(t('reports.budgetLabel') || t('market.budgetLabel'))}: ${escapeHtml(formatMoney(row.budgeted, annual.currency))}</div>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div style="display: flex; flex-direction: column; gap: 8px;">
        <button type="button" id="btn-annual-copy" class="btn btn-primary" style="width: 100%;">
          ${renderIcon('shareQr', 'sm')} <span>${escapeHtml(t('reports.copyAnnualBtn'))}</span>
        </button>
        <button type="button" id="btn-annual-csv" class="btn btn-ghost" style="width: 100%;">
          ${renderIcon('export', 'sm')} <span>${escapeHtml(t('reports.downloadCsvBtn'))}</span>
        </button>
      </div>
    </div>
  `;

  openModal(`${t('reports.annualSummaryTitle')} ${annual.year}`, html, { icon: 'reports' });

  document.getElementById('btn-annual-copy')?.addEventListener('click', async () => {
    const text = formatAnnualSummaryText(annual, locale);
    const done = await shareOrCopy({
      title: `${t('reports.annualSummaryTitle')} ${annual.year}`,
      text,
      successToast: t('reports.reportCopied'),
      fallbackTitle: t('reports.annualSummaryTitle')
    });
    if (done) closeModal();
  });

  document.getElementById('btn-annual-csv')?.addEventListener('click', () => {
    const csv = formatAnnualSummaryCsv(annual, locale);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `anotado-resumen-${annual.year}-${annual.currency}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(t('reports.csvDownloaded'));
    closeModal();
  });
}

/**
 * Renderiza la vista de Reportes de Compras.
 */
export async function renderReports(container, { navigate } = {}) {
  const [lists, allProducts] = await Promise.all([
    getAll('shopping_lists'),
    getAll('products')
  ]);

  const report = buildPurchaseReport(lists, allProducts, {
    year: selectedYear,
    month: selectedMonth,
    currency: selectedCurrency
  });

  selectedYear = report.year;
  selectedCurrency = report.currency;

  const locale = t('app.localeCode');
  const periodLabel = report.month === 'ALL'
    ? String(report.year)
    : `${getMonthName(report.month, locale)} ${report.year}`;

  const tripsLabel = report.tripsCount === 1 ? t('reports.tripSingle') : t('reports.tripsCount');

  container.innerHTML = `
    <section>
      <div class="toolbar">
        <div>
          <h1 class="heading-with-icon" style="margin: 0; font-size: 1.4rem; font-weight: 900;">${renderIcon('reports', 'md')} <span>${escapeHtml(t('reports.title'))}</span></h1>
          <span style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(t('reports.subtitle'))}</span>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" id="btn-reports-back" class="btn btn-sm btn-ghost">
            ◀ ${escapeHtml(t('market.backToLists'))}
          </button>
          ${report.annualSummary.tripsCount > 0 ? `
            <button type="button" id="btn-annual-summary" class="btn btn-sm btn-ghost">
              📆 ${escapeHtml(t('reports.annualSummaryBtn'))}
            </button>
          ` : ''}
          ${report.tripsCount > 0 ? `
            <button type="button" id="btn-reports-share" class="btn btn-sm btn-primary">
              ${renderIcon('shareQr', 'sm')} <span>${escapeHtml(t('reports.shareReport'))}</span>
            </button>
          ` : ''}
        </div>
      </div>

      ${report.totalArchivedCount === 0 ? `
        <div class="empty-state">
          <div style="margin-bottom: 10px;">${renderIcon('reports', 'lg')}</div>
          <p style="margin: 0; font-weight: 600;">${escapeHtml(t('reports.emptyState'))}</p>
        </div>
      ` : `
        <div class="card" style="margin-bottom: 16px;">
          <div class="report-filters">
            <div class="field" style="margin-bottom: 0;">
              <label for="rep-year">${escapeHtml(t('reports.yearLabel'))}</label>
              <select id="rep-year" class="select">
                ${report.availableYears.map((y) => `
                  <option value="${y}" ${y === report.year ? 'selected' : ''}>${y}</option>
                `).join('')}
              </select>
            </div>

            <div class="field" style="margin-bottom: 0;">
              <label for="rep-month">${escapeHtml(t('reports.monthLabel'))}</label>
              <select id="rep-month" class="select">
                <option value="ALL" ${report.month === 'ALL' ? 'selected' : ''}>${escapeHtml(t('reports.allYear'))}</option>
                ${Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => `
                  <option value="${m}" ${Number(report.month) === m ? 'selected' : ''}>${escapeHtml(getMonthName(m, locale))}</option>
                `).join('')}
              </select>
            </div>

            ${report.availableCurrencies.length > 1 ? `
              <div class="field" style="margin-bottom: 0;">
                <label for="rep-currency">${escapeHtml(t('reports.currencyLabel'))}</label>
                <select id="rep-currency" class="select">
                  ${report.availableCurrencies.map((c) => `
                    <option value="${escapeHtml(c)}" ${c === report.currency ? 'selected' : ''}>${escapeHtml(c)}</option>
                  `).join('')}
                </select>
              </div>
            ` : ''}
          </div>
          ${report.month !== 'ALL' ? `
            <div style="margin-top: 12px;">
              <button type="button" id="btn-back-to-annual" class="btn btn-sm btn-ghost">
                📆 ${escapeHtml(t('reports.backToAnnual'))}
              </button>
            </div>
          ` : ''}
        </div>

        ${report.tripsCount === 0 ? `
          <div class="empty-state">
            <div style="font-size: 2rem; margin-bottom: 8px;">📅</div>
            <p style="margin: 0; font-weight: 600;">${escapeHtml(t('reports.emptyPeriod'))}</p>
          </div>
        ` : `
          <div class="report-kpi-grid" style="margin-bottom: 16px;">
            <div class="card">
              <div style="font-size: 0.85rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('reports.totalSpent'))}</div>
              <div class="mono-num" style="font-size: 1.35rem; color: var(--primary); margin-top: 4px;">
                ${escapeHtml(formatMoney(report.totalSpent, report.currency))}
              </div>
              <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 4px;">
                ${report.tripsCount} ${escapeHtml(tripsLabel)}
              </div>
            </div>

            <div class="card">
              <div style="font-size: 0.85rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('reports.totalBudgeted'))}</div>
              <div class="mono-num" style="font-size: 1.35rem; margin-top: 4px;">
                ${report.hasBudget ? escapeHtml(formatMoney(report.totalBudgeted, report.currency)) : '—'}
              </div>
              <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 4px;">
                ${escapeHtml(periodLabel)}
              </div>
            </div>

            <div class="card">
              <div style="font-size: 0.85rem; color: var(--text-muted); font-weight: 700;">
                ${escapeHtml(report.hasBudget ? (report.isExceeded ? t('reports.budgetOver') : t('reports.budgetSaved')) : t('reports.noBudgetTrips'))}
              </div>
              <div class="mono-num" style="font-size: 1.35rem; margin-top: 4px; color: ${report.hasBudget ? (report.isExceeded ? 'var(--danger)' : 'var(--primary)') : 'var(--text-muted)'};">
                ${report.hasBudget ? escapeHtml(formatMoney(Math.abs(report.budgetDiff), report.currency)) : '—'}
              </div>
              ${report.hasBudget ? `
                <progress class="budget-progress ${report.isExceeded ? 'exceeded' : ''}" style="margin-top: 8px;" max="100" value="${Math.round(report.progressPct)}" aria-label="${escapeHtml(t('reports.totalBudgeted'))}"></progress>
              ` : ''}
            </div>
          </div>

          ${report.month === 'ALL' && report.monthlyRows.length > 0 ? `
            <div class="card" style="margin-bottom: 16px;">
              <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
                <h2 style="margin: 0; font-size: 1.05rem; font-weight: 800;">📅 ${escapeHtml(t('reports.monthlyBreakdown'))}</h2>
                <span style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(t('reports.viewMonthHint'))}</span>
              </div>

              <div class="report-mini-stats">
                <div class="report-mini-stat">
                  <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('reports.avgMonthly'))}</div>
                  <div class="mono-num" style="font-size: 1rem; margin-top: 2px;">${escapeHtml(formatMoney(report.annualSummary.avgMonthlySpent, report.currency))}</div>
                </div>
                ${report.annualSummary.highestMonth ? `
                  <div class="report-mini-stat">
                    <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('reports.highestMonth'))}</div>
                    <div style="font-size: 0.9rem; font-weight: 800; margin-top: 2px;">
                      ${escapeHtml(getMonthName(report.annualSummary.highestMonth.month, locale))} ·
                      <span class="mono-num" style="color: var(--danger);">${escapeHtml(formatMoney(report.annualSummary.highestMonth.spent, report.currency))}</span>
                    </div>
                  </div>
                ` : ''}
                ${report.annualSummary.lowestMonth ? `
                  <div class="report-mini-stat">
                    <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(t('reports.lowestMonth'))}</div>
                    <div style="font-size: 0.9rem; font-weight: 800; margin-top: 2px;">
                      ${escapeHtml(getMonthName(report.annualSummary.lowestMonth.month, locale))} ·
                      <span class="mono-num" style="color: var(--primary);">${escapeHtml(formatMoney(report.annualSummary.lowestMonth.spent, report.currency))}</span>
                    </div>
                  </div>
                ` : ''}
              </div>

              <div style="display: flex; flex-direction: column; gap: 8px;">
                ${report.monthlyRows.map((row) => {
                  const deltaText = formatDeltaBadgeText(row.deltaFromPrevPct);
                  return `
                    <button type="button" class="report-month-btn" data-rep-month="${row.month}">
                      <div class="report-bar-header">
                        <span style="font-weight: 800;">
                          ${escapeHtml(getMonthName(row.month, locale))}
                          <span style="font-size: 0.78rem; color: var(--text-muted); font-weight: 600;">(${row.tripsCount})</span>
                          ${deltaText ? `<span style="font-size: 0.78rem; font-weight: 700; margin-left: 6px; color: ${row.deltaFromPrevPct > 0 ? 'var(--danger)' : 'var(--primary)'};">${escapeHtml(deltaText)}</span>` : ''}
                        </span>
                        <span class="mono-num" style="font-size: 0.9rem;">
                          <span style="color: ${row.isExceeded ? 'var(--danger)' : 'var(--primary)'};">${escapeHtml(formatMoney(row.spent, report.currency))}</span>
                          ${row.hasBudget ? ` / ${escapeHtml(formatMoney(row.budgeted, report.currency))}` : ''}
                        </span>
                      </div>
                      <progress class="budget-progress ${row.isExceeded ? 'exceeded' : ''}" max="100" value="${row.shareOfMaxPct}"></progress>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}

          <div class="card" style="margin-bottom: 16px;">
            <h2 style="margin: 0 0 12px; font-size: 1.05rem; font-weight: 800;">🏷️ ${escapeHtml(t('reports.categoryBreakdown'))}</h2>
            <div style="display: flex; flex-direction: column; gap: 12px;">
              ${report.categories.map((c) => {
                const catIcon = getMarketCategoryIconName(c.category);
                return `
                <div class="report-bar-row">
                  <div class="report-bar-header">
                    <span class="inline-with-icon" style="font-weight: 700;">
                      ${catIcon ? renderIcon(catIcon, 'sm') : ''}<span>${escapeHtml(t('market.categories.' + c.category))}</span>
                      <span style="font-size: 0.8rem; color: var(--text-muted); font-weight: 600;">(${c.count})</span>
                    </span>
                    <span class="mono-num" style="font-size: 0.92rem;">
                      ${escapeHtml(formatMoney(c.spent, report.currency))}
                      <span style="color: var(--text-muted); font-size: 0.8rem;">(${c.pct}% ${escapeHtml(t('reports.ofTotal'))})</span>
                    </span>
                  </div>
                  <progress class="budget-progress" max="100" value="${c.pct}" aria-label="${escapeHtml(t('market.categories.' + c.category))}"></progress>
                </div>
              `;
              }).join('')}
            </div>
          </div>

          <div class="card">
            <h2 style="margin: 0 0 12px; font-size: 1.05rem; font-weight: 800;">🧾 ${escapeHtml(t('reports.purchasesDetail'))}</h2>
            <div style="display: flex; flex-direction: column; gap: 10px;">
              ${report.purchases.map((p) => {
                const dateFormatted = new Date(parseLocalDateToNoonMs(p.dateStr)).toLocaleDateString(locale, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric'
                });
                const over = p.budgetLimit > 0 && p.totalSpent > p.budgetLimit;
                return `
                  <div class="product-row" style="justify-content: space-between; flex-wrap: wrap;">
                    <div>
                      <div style="font-weight: 800;">${escapeHtml(p.title)}</div>
                      <div style="font-size: 0.82rem; color: var(--text-muted);">
                        📅 ${escapeHtml(dateFormatted)} · ${p.boughtCount}/${p.totalItemsCount} ${escapeHtml(t('market.boughtItemsCount'))}
                      </div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                      <div style="text-align: right;">
                        <div class="mono-num" style="color: ${over ? 'var(--danger)' : 'var(--primary)'};">
                          ${escapeHtml(formatMoney(p.totalSpent, p.currency))}
                        </div>
                        ${p.budgetLimit > 0 ? `
                          <div style="font-size: 0.78rem; color: var(--text-muted);">
                            ${escapeHtml(t('market.budgetLabel'))}: ${escapeHtml(formatMoney(p.budgetLimit, p.currency))}
                          </div>
                        ` : ''}
                      </div>
                      <button type="button" class="btn btn-sm btn-ghost" data-rep-open="${escapeHtml(p.id)}">
                        ${escapeHtml(t('market.openList'))}
                      </button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `}
      `}
    </section>
  `;

  document.getElementById('btn-reports-back')?.addEventListener('click', () => {
    navigate('market');
  });

  document.getElementById('btn-annual-summary')?.addEventListener('click', () => {
    openAnnualSummaryModal(report, locale);
  });

  document.getElementById('btn-back-to-annual')?.addEventListener('click', () => {
    selectedMonth = 'ALL';
    renderReports(container, { navigate });
  });

  document.getElementById('btn-reports-share')?.addEventListener('click', async () => {
    const text = formatReportForShare(report, periodLabel);
    await shareOrCopy({
      title: `${t('reports.title')} (${periodLabel})`,
      text,
      successToast: t('reports.reportCopied'),
      fallbackTitle: t('reports.shareReport')
    });
  });

  document.getElementById('rep-year')?.addEventListener('change', (e) => {
    selectedYear = Number(e.target.value);
    renderReports(container, { navigate });
  });

  document.getElementById('rep-month')?.addEventListener('change', (e) => {
    selectedMonth = e.target.value === 'ALL' ? 'ALL' : Number(e.target.value);
    renderReports(container, { navigate });
  });

  document.getElementById('rep-currency')?.addEventListener('change', (e) => {
    selectedCurrency = e.target.value;
    selectedYear = null;
    selectedMonth = 'ALL';
    renderReports(container, { navigate });
  });

  container.querySelectorAll('[data-rep-month]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMonth = Number(btn.getAttribute('data-rep-month'));
      renderReports(container, { navigate });
    });
  });

  container.querySelectorAll('[data-rep-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate('market', { listId: btn.getAttribute('data-rep-open') });
    });
  });
}
