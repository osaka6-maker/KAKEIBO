import {
  escapeHTML,
  formatCurrency,
  formatDateJapanese,
  getCycle,
  isSmallTreatExpense,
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
  const sortedFixed = [];
  let totalVariable = 0;
  let totalFixed = 0;

  Object.entries(categoryTotals).forEach(([id, data]) => {
    if (data.type === 'fixed') {
      sortedFixed.push({ id, ...data });
      totalFixed += data.amount;
    } else if (data.type !== 'income') {
      sortedVariable.push({ id, ...data });
      totalVariable += data.amount;
    }
  });
  sortedVariable.sort((a, b) => b.amount - a.amount);
  sortedFixed.sort((a, b) => b.amount - a.amount);

  // Group by date like a minimalist bank statement; tap any row to edit/delete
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

  const ledgerHTML =
    groupedByDate.length === 0
      ? `<div class="bg-white rounded-2xl p-8 text-center text-sm text-slate-500 border border-slate-200">この期間の明細はまだありません</div>`
      : groupedByDate
          .map(
            (grp) => `
        <section class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <header class="bg-slate-50/80 px-4 py-2 border-b border-slate-100 flex items-center justify-between">
            <span class="text-xs font-bold text-slate-500">${escapeHTML(formatDateJapanese(grp.date))}</span>
            <span class="num text-xs font-medium text-slate-500">-${formatCurrency(grp.dayTotal)}</span>
          </header>
          <div class="divide-y divide-slate-100">
            ${grp.items
              .map((exp) => {
                const isIncome = exp.type === 'income';
                const isVisa = exp.source === 'gmail_visa';
                const isTreat = isSmallTreatExpense(exp, appData.categories);
                const catName =
                  exp.type === 'fixed'
                    ? exp.name || getCategoryName(exp.categoryId)
                    : getCategoryName(exp.categoryId);
                const primaryLabel = exp.memo || exp.merchant || catName;

                // Quiet, unobtrusive secondary metadata line (no noisy colored badges)
                const metaParts = [catName];
                if (isVisa) metaParts.push('VISA');
                if (isTreat) metaParts.push('小さな贅沢');

                return `
                  <button type="button" class="edit-exp-btn w-full text-left px-4 py-3.5 hover:bg-slate-50 active:bg-slate-100 transition-colors flex items-center justify-between gap-4" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}">
                    <div class="min-w-0 flex-1">
                      <div class="text-[15px] font-bold text-slate-900 truncate">${escapeHTML(primaryLabel)}</div>
                      <div class="text-xs text-slate-400 mt-0.5 truncate">${escapeHTML(metaParts.join(' · '))}</div>
                    </div>
                    <span class="num text-base font-bold shrink-0 ${isIncome ? 'text-blue-700' : 'text-slate-900'}">
                      ${isIncome ? '+' : '-'}${formatCurrency(exp.amount)}
                    </span>
                  </button>`;
              })
              .join('')}
          </div>
        </section>`
          )
          .join('');

  return `
    <div class="flex items-center justify-between gap-2">
      <div>
        <h2 class="text-lg font-bold text-slate-900">${cycle.label} の明細</h2>
        <p class="text-xs text-slate-500">項目をタップすると編集・削除できます</p>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" id="export-md-btn" class="text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 px-3 py-2 rounded-lg">
          Markdown
        </button>
        <button type="button" id="export-csv-btn" class="text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 px-3 py-2 rounded-lg">
          CSV
        </button>
      </div>
    </div>

    <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
      <div class="grid grid-cols-3 gap-2 text-center">
        <div>
          <div class="text-xs text-slate-500">支出合計</div>
          <div class="num text-lg font-bold text-slate-900 mt-1">${formatCurrency(totalExpense)}</div>
        </div>
        <div class="border-x border-slate-100">
          <div class="text-xs text-slate-500">変動費</div>
          <div class="num text-lg font-bold text-slate-900 mt-1">${formatCurrency(totalVariable)}</div>
        </div>
        <div>
          <div class="text-xs text-slate-500">小さな贅沢</div>
          <div class="num text-lg font-bold text-slate-900 mt-1">${formatCurrency(summary.smallTreats.cycleTotal)}</div>
        </div>
      </div>

      ${
        sortedVariable.length || sortedFixed.length
          ? `<details class="group pt-3 border-t border-slate-100">
              <summary class="flex items-center justify-between cursor-pointer text-sm font-bold text-slate-700">
                <span>カテゴリ別小計（前月比）</span>
                <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180"></i>
              </summary>
              <div class="mt-3 space-y-2">
                <div class="flex justify-between items-center text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
                  <span>変動費 計</span>
                  <div class="flex items-center"><span class="num">${formatCurrency(totalVariable)}</span>${getDiffHTML(totalVariable, prevTotalVariable)}</div>
                </div>
                ${sortedVariable
                  .map(
                    (cat) => `
                  <div class="flex justify-between items-center text-sm py-1">
                    <span class="text-slate-700">${getCategoryName(cat.id)}</span>
                    <div class="flex items-center"><span class="num font-bold text-slate-900">${formatCurrency(cat.amount)}</span>${getDiffHTML(cat.amount, prevCategoryTotals[cat.id] || 0)}</div>
                  </div>`
                  )
                  .join('')}
                ${
                  sortedFixed.length
                    ? `<div class="pt-2 mt-2 border-t border-slate-100 flex justify-between items-center text-sm font-bold text-slate-700">
                        <span>固定費 計</span>
                        <span class="num">${formatCurrency(totalFixed)}</span>
                      </div>`
                    : ''
                }
                ${
                  totalIncome > 0
                    ? `<div class="pt-1 flex justify-between items-center text-sm font-bold text-blue-700">
                        <span>臨時収入 計</span>
                        <span class="num">+${formatCurrency(totalIncome)}</span>
                      </div>`
                    : ''
                }
              </div>
            </details>`
          : ''
      }
    </section>

    <div class="space-y-3">${ledgerHTML}</div>
  `;
};
