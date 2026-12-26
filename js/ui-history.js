import {
  escapeHTML,
  formatCurrency,
  formatDateJapanese,
  getCategoryStyle,
  getCycle,
  parseLocalDate
} from './cycle.js';

export const renderHistoryHTML = ({ appData, summary, showMoMDiff, getCategoryName }) => {
  const { cycle, cycleExpenses, allExpenses } = summary;

  let prevYear = cycle.year;
  let prevMonth = cycle.month - 1;
  if (prevMonth < 1) {
    prevMonth = 12;
    prevYear -= 1;
  }

  const prevCategoryTotals = {};
  let prevTotalVariable = 0;

  allExpenses.forEach((e) => {
    if (e.is_deleted || !e.date) return;
    const c = getCycle(e.date);
    if (c.year === prevYear && c.month === prevMonth && e.type !== 'income') {
      const keyId = String(e.categoryId) === 'fixed_auto' ? e.fixedCostId : e.categoryId;
      prevCategoryTotals[keyId] = (prevCategoryTotals[keyId] || 0) + (Number(e.amount) || 0);
      if (e.type === 'expense' || e.type === 'variable') prevTotalVariable += Number(e.amount) || 0;
    }
  });

  const getDiffHTML = (curr, prev) => {
    if (!showMoMDiff || (!curr && !prev)) return '';
    const diff = curr - prev;
    if (diff === 0) return `<span class="num text-xs text-slate-400 ml-2">±0</span>`;
    const signStr = diff > 0 ? '+' : '-';
    const color = diff > 0 ? 'text-red-600' : 'text-emerald-700';
    return `<span class="num text-xs ${color} ml-2 font-medium">${signStr}${formatCurrency(Math.abs(diff))}</span>`;
  };

  const sortedExpenses = [...cycleExpenses].sort((a, b) => parseLocalDate(b.date) - parseLocalDate(a.date));
  const totalExpense = sortedExpenses.filter((e) => e.type !== 'income').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const totalIncome = sortedExpenses.filter((e) => e.type === 'income').reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const categoryTotals = sortedExpenses.reduce((acc, exp) => {
    const keyId = String(exp.categoryId) === 'fixed_auto' ? exp.fixedCostId : exp.categoryId;
    if (!acc[keyId]) acc[keyId] = { amount: 0, type: exp.type };
    acc[keyId].amount += Number(exp.amount) || 0;
    return acc;
  }, {});

  const sortedVariable = [];
  let totalVariable = 0;
  let totalFixed = 0;

  Object.entries(categoryTotals).forEach(([id, data]) => {
    if (data.type === 'fixed') {
      totalFixed += data.amount;
    } else if (data.type !== 'income') {
      sortedVariable.push({ id, ...data });
      totalVariable += data.amount;
    }
  });
  sortedVariable.sort((a, b) => b.amount - a.amount);

  // Group into ONE clean continuous ledger sheet (Moneytree / SMBC Olive style)
  const groupedByDate = [];
  const dateMap = new Map();
  sortedExpenses.forEach((exp) => {
    const key = exp.date || '日付不明';
    if (!dateMap.has(key)) {
      const grp = { date: key, items: [], dayTotal: 0 };
      dateMap.set(key, grp);
      groupedByDate.push(grp);
    }
    const grp = dateMap.get(key);
    grp.items.push(exp);
    if (exp.type !== 'income') grp.dayTotal += Number(exp.amount) || 0;
  });

  const cleanTitle = (str) => String(str || '').replace(/\s*\(VISA自動\)\s*/g, '').replace(/／ＮＦＣ$/g, '').trim();

  const ledgerSectionsHTML =
    groupedByDate.length === 0
      ? `<div class="p-8 text-center text-sm text-slate-500">この期間の明細はまだありません</div>`
      : groupedByDate
          .map(
            (grp) => `
          <div class="bg-slate-50 px-4 py-1.5 border-y border-slate-100 first:border-t-0 flex items-center justify-between">
            <span class="text-xs font-bold text-slate-500">${escapeHTML(formatDateJapanese(grp.date))}</span>
            <span class="num text-xs text-slate-500">-${formatCurrency(grp.dayTotal)}</span>
          </div>
          <div class="divide-y divide-slate-100">
            ${grp.items
              .map((exp) => {
                const isIncome = exp.type === 'income';
                const catName =
                  exp.type === 'fixed'
                    ? exp.name || getCategoryName(exp.categoryId)
                    : getCategoryName(exp.categoryId);
                const style = getCategoryStyle(exp.categoryId, catName, exp.type);
                const label = cleanTitle(exp.memo || exp.merchant) || catName;
                const catBadgeHTML = style.isUnassigned
                  ? `<span class="text-xs text-slate-400">${escapeHTML(catName)}</span>`
                  : `<span class="inline-block text-xs font-bold px-2 py-0.5 rounded-md border ${style.pill}">${escapeHTML(catName)}</span>`;

                return `
                  <button type="button" class="edit-exp-btn w-full text-left px-3.5 py-2.5 hover:bg-slate-50 active:bg-slate-100 transition-colors flex items-center justify-between gap-3" style="border-left: 4px solid ${style.bar}" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}">
                    <div class="min-w-0 flex-1">
                      <div class="text-sm font-bold text-slate-900 truncate">${escapeHTML(label)}</div>
                      <div class="mt-0.5">${catBadgeHTML}</div>
                    </div>
                    <span class="num text-[15px] font-bold shrink-0 ${isIncome ? 'text-blue-700' : 'text-slate-900'}">
                      ${isIncome ? '+' : '-'}${formatCurrency(exp.amount)}
                    </span>
                  </button>`;
              })
              .join('')}
          </div>`
          )
          .join('');

  return `
    <!-- Slim Monthly Summary + Export -->
    <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-baseline gap-3">
          <div>
            <div class="text-xs text-slate-500">変動費</div>
            <div class="num text-lg font-bold text-slate-900">${formatCurrency(totalVariable)}</div>
          </div>
          <div class="pl-3 border-l border-slate-100">
            <div class="text-xs text-slate-500">支出計</div>
            <div class="num text-base font-bold text-slate-700">${formatCurrency(totalExpense)}</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" id="export-md-btn" class="text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 px-2.5 py-1.5 rounded-lg">MD</button>
          <button type="button" id="export-csv-btn" class="text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 px-2.5 py-1.5 rounded-lg">CSV</button>
        </div>
      </div>

      ${
        sortedVariable.length
          ? `<details class="group pt-2.5 border-t border-slate-100">
              <summary class="flex items-center justify-between cursor-pointer text-xs font-bold text-slate-600">
                <span>カテゴリ別小計（前月比）</span>
                <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180"></i>
              </summary>
              <div class="mt-2.5 space-y-1.5">
                <div class="flex justify-between items-center text-sm font-bold text-slate-900 pb-1.5 border-b border-slate-100">
                  <span>変動費 計</span>
                  <div class="flex items-center"><span class="num">${formatCurrency(totalVariable)}</span>${getDiffHTML(totalVariable, prevTotalVariable)}</div>
                </div>
                ${sortedVariable
                  .map((cat) => {
                    const cName = getCategoryName(cat.id);
                    const cStyle = getCategoryStyle(cat.id, cName, 'variable');
                    return `
                  <div class="flex justify-between items-center text-sm py-0.5">
                    <span class="flex items-center gap-2 text-slate-700">
                      ${cStyle.isUnassigned ? `<span class="w-2.5 h-2.5 rounded-full border border-slate-300 inline-block shrink-0"></span>` : `<span class="w-2.5 h-2.5 rounded-full inline-block shrink-0" style="background:${cStyle.bar}"></span>`}
                      <span>${cName}</span>
                    </span>
                    <div class="flex items-center"><span class="num font-bold text-slate-900">${formatCurrency(cat.amount)}</span>${getDiffHTML(cat.amount, prevCategoryTotals[cat.id] || 0)}</div>
                  </div>`;
                  })
                  .join('')}
                ${totalFixed > 0 ? `<div class="pt-1.5 mt-1 border-t border-slate-100 flex justify-between text-xs text-slate-500"><span>固定費 計</span><span class="num">${formatCurrency(totalFixed)}</span></div>` : ''}
                ${totalIncome > 0 ? `<div class="flex justify-between text-xs text-blue-700 font-bold"><span>臨時収入 計</span><span class="num">+${formatCurrency(totalIncome)}</span></div>` : ''}
              </div>
            </details>`
          : ''
      }
    </section>

    <!-- Single Continuous Bank Ledger Sheet -->
    <section class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden" aria-label="明細一覧">
      ${ledgerSectionsHTML}
    </section>
  `;
};
