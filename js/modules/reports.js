/**
 * Módulo 5: Reportes de Compras
 * Analiza lo gastado vs. presupuestado por año y mes, y desglosa lo comprado por categoría.
 */

import { getAll } from '../core/db.js';
import { t } from '../core/i18n.js';
import { CURRENCIES, formatMoney, getDefaultCurrency } from '../core/currency.js';
import { escapeHtml } from '../core/ui.js';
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

  const monthlyRows = [...monthMap.values()]
    .sort((a, b) => a.month - b.month)
    .map((m) => {
      const spent = m.spentMinor / factor;
      const budgeted = m.budgetMinor / factor;
      const hasBudget = m.budgetMinor > 0;
      const diff = (m.budgetMinor - m.spentMinor) / factor;
      const isExceeded = hasBudget && m.spentMinor > m.budgetMinor;
      const progressPct = hasBudget ? Math.min(100, (m.spentMinor / m.budgetMinor) * 100) : 0;
      return {
        month: m.month,
        spent,
        budgeted,
        hasBudget,
        diff,
        isExceeded,
        progressPct,
        tripsCount: m.tripsCount
      };
    });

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
    categories,
    purchases
  };
}

function getMonthName(monthNum, locale) {
  const raw = new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2026, monthNum - 1, 1));
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Formatea un reporte en texto plano para compartir por WhatsApp / mensajería.
 */
export function formatReportForShare(report, periodLabel) {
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
          <h1 style="margin: 0; font-size: 1.4rem; font-weight: 900;">📊 ${escapeHtml(t('reports.title'))}</h1>
          <span style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(t('reports.subtitle'))}</span>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" id="btn-reports-back" class="btn btn-sm btn-ghost">
            ◀ ${escapeHtml(t('market.backToLists'))}
          </button>
          ${report.tripsCount > 0 ? `
            <button type="button" id="btn-reports-share" class="btn btn-sm btn-primary">
              💬 ${escapeHtml(t('reports.shareReport'))}
            </button>
          ` : ''}
        </div>
      </div>

      ${report.totalArchivedCount === 0 ? `
        <div class="empty-state">
          <div style="font-size: 2.2rem; margin-bottom: 8px;">📊</div>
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
              <div style="display: flex; flex-direction: column; gap: 8px;">
                ${report.monthlyRows.map((row) => `
                  <button type="button" class="report-month-btn" data-rep-month="${row.month}">
                    <div class="report-bar-header">
                      <span style="font-weight: 800;">${escapeHtml(getMonthName(row.month, locale))}</span>
                      <span class="mono-num" style="font-size: 0.9rem;">
                        <span style="color: ${row.isExceeded ? 'var(--danger)' : 'var(--primary)'};">${escapeHtml(formatMoney(row.spent, report.currency))}</span>
                        ${row.hasBudget ? ` / ${escapeHtml(formatMoney(row.budgeted, report.currency))}` : ''}
                      </span>
                    </div>
                    ${row.hasBudget ? `
                      <progress class="budget-progress ${row.isExceeded ? 'exceeded' : ''}" max="100" value="${Math.round(row.progressPct)}"></progress>
                    ` : ''}
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div class="card" style="margin-bottom: 16px;">
            <h2 style="margin: 0 0 12px; font-size: 1.05rem; font-weight: 800;">🏷️ ${escapeHtml(t('reports.categoryBreakdown'))}</h2>
            <div style="display: flex; flex-direction: column; gap: 12px;">
              ${report.categories.map((c) => `
                <div class="report-bar-row">
                  <div class="report-bar-header">
                    <span style="font-weight: 700;">
                      ${escapeHtml(t('market.categories.' + c.category))}
                      <span style="font-size: 0.8rem; color: var(--text-muted); font-weight: 600;">(${c.count})</span>
                    </span>
                    <span class="mono-num" style="font-size: 0.92rem;">
                      ${escapeHtml(formatMoney(c.spent, report.currency))}
                      <span style="color: var(--text-muted); font-size: 0.8rem;">(${c.pct}% ${escapeHtml(t('reports.ofTotal'))})</span>
                    </span>
                  </div>
                  <progress class="budget-progress" max="100" value="${c.pct}" aria-label="${escapeHtml(t('market.categories.' + c.category))}"></progress>
                </div>
              `).join('')}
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
