import { escapeHTML, formatCurrency, getCycle, isSmallTreatExpense, parseLocalDate } from './cycle.js';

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
    if (diff === 0) return `<span class="text-[11px] text-gray-400 ml-1.5 whitespace-nowrap font-medium">±0</span>`;
    const signStr = diff > 0 ? '+' : '-';
    const color = diff > 0 ? 'text-rose-500' : 'text-blue-500';
    const pct = prev > 0 ? Math.round((diff / prev) * 100) : curr > 0 ? 100 : 0;
    const pctStr = prev > 0 ? `${diff > 0 ? '+' : ''}${pct}%` : 'New';
    return `<span class="text-[11px] ${color} ml-1.5 font-medium whitespace-nowrap">${pctStr} (${signStr}${formatCurrency(Math.abs(diff))})</span>`;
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
  const sortedIncome = [];
  let totalVariable = 0;
  let totalFixed = 0;
  let totalIncomeCat = 0;

  Object.entries(categoryTotals).forEach(([id, data]) => {
    if (data.type === 'fixed') {
      sortedFixed.push({ id, ...data });
      totalFixed += data.amount;
    } else if (data.type === 'income') {
      sortedIncome.push({ id, ...data });
      totalIncomeCat += data.amount;
    } else {
      sortedVariable.push({ id, ...data });
      totalVariable += data.amount;
    }
  });
  sortedVariable.sort((a, b) => b.amount - a.amount);
  sortedFixed.sort((a, b) => b.amount - a.amount);
  sortedIncome.sort((a, b) => b.amount - a.amount);

  const subtotalsHTML =
    sortedVariable.length || sortedFixed.length || sortedIncome.length
      ? `
    <section class="border-t border-gray-100 pt-3 mt-3 text-left" aria-label="カテゴリ別小計">
      <div class="space-y-2.5">
        ${
          sortedVariable.length
            ? `<article class="bg-emerald-50/70 rounded-xl p-3 border border-emerald-100">
                <header class="flex justify-between items-center text-xs font-bold text-emerald-800 border-b border-emerald-200/60 pb-1.5 mb-1.5">
                  <span>変動費</span>
                  <div class="flex items-center"><span>${formatCurrency(totalVariable)}</span>${getDiffHTML(totalVariable, prevTotalVariable)}</div>
                </header>
                <div>
                  ${sortedVariable
                    .map(
                      (cat) => `
                    <div class="flex justify-between items-center text-xs py-1 border-b border-emerald-100/50 last:border-0">
                      <span class="text-emerald-800">${getCategoryName(cat.id)}</span>
                      <div class="flex items-center"><span class="font-bold text-emerald-900">${formatCurrency(cat.amount)}</span>${getDiffHTML(cat.amount, prevCategoryTotals[cat.id] || 0)}</div>
                    </div>`
                    )
                    .join('')}
                </div>
              </article>`
            : ''
        }
        ${
          sortedFixed.length
            ? `<details class="group bg-indigo-50/70 rounded-xl border border-indigo-100">
                <summary class="flex justify-between items-center cursor-pointer list-none p-3 font-bold text-xs text-indigo-800">
                  <div class="flex items-center"><i data-lucide="chevron-right" class="w-4 h-4 mr-1 transition-transform group-open:rotate-90"></i><span>固定費</span></div>
                  <span>${formatCurrency(totalFixed)}</span>
                </summary>
                <div class="px-3 pb-3 space-y-1 border-t border-indigo-200/50 pt-2 text-xs">
                  ${sortedFixed
                    .map((cat) => {
                      const sample = sortedExpenses.find(
                        (e) => String(e.fixedCostId) === String(cat.id) || String(e.categoryId) === String(cat.id)
                      );
                      const name = sample?.type === 'fixed' ? sample.name || getCategoryName(sample.categoryId) : getCategoryName(cat.id);
                      return `<div class="flex justify-between"><span class="text-indigo-700">${escapeHTML(name)}</span><span class="font-bold text-indigo-900">${formatCurrency(cat.amount)}</span></div>`;
                    })
                    .join('')}
                </div>
              </details>`
            : ''
        }
        ${
          sortedIncome.length
            ? `<article class="bg-blue-50/70 rounded-xl p-3 border border-blue-100 text-xs">
                <header class="flex justify-between font-bold text-blue-800 border-b border-blue-200/50 pb-1.5 mb-1.5">
                  <span>収入</span><span>+${formatCurrency(totalIncomeCat)}</span>
                </header>
                ${sortedIncome
                  .map(
                    (cat) =>
                      `<div class="flex justify-between py-0.5"><span class="text-blue-700">${getCategoryName(cat.id)}</span><span class="font-bold text-blue-900">+${formatCurrency(cat.amount)}</span></div>`
                  )
                  .join('')}
              </article>`
            : ''
        }
      </div>
    </section>`
      : '';

  const listHTML =
    sortedExpenses.length === 0
      ? `<div class="text-center text-gray-400 text-sm py-10">まだ記録がありません</div>`
      : `<div class="space-y-2.5" role="list">` +
        sortedExpenses
          .map((exp) => {
            const isIncome = exp.type === 'income';
            const isVisa = exp.source === 'gmail_visa';
            const isTreat = isSmallTreatExpense(exp, appData.categories);
            const icon = isVisa
              ? '<i data-lucide="credit-card" class="w-4 h-4"></i>'
              : exp.type === 'fixed'
                ? '<i data-lucide="receipt" class="w-4 h-4"></i>'
                : isIncome
                  ? '<i data-lucide="coins" class="w-4 h-4"></i>'
                  : '<i data-lucide="wallet" class="w-4 h-4"></i>';
            const iconBg = isVisa
              ? 'bg-teal-100 text-teal-700'
              : exp.type === 'fixed' || isIncome
                ? 'bg-blue-100 text-blue-600'
                : 'bg-emerald-100 text-emerald-600';

            const name =
              exp.type === 'fixed'
                ? exp.name || getCategoryName(exp.categoryId)
                : getCategoryName(exp.categoryId);

            return `
            <article class="bg-white p-3.5 rounded-xl shadow-sm border border-gray-100 flex justify-between items-center gap-2" role="listitem">
              <div class="flex items-center min-w-0 flex-1">
                <div class="p-2 rounded-lg mr-2.5 ${iconBg} shrink-0">${icon}</div>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <h4 class="font-bold text-sm text-gray-800 truncate">${escapeHTML(name)}</h4>
                    ${isVisa ? `<span class="text-[9px] font-bold bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded">VISA自動</span>` : ''}
                    ${isTreat ? `<span class="text-[9px] font-bold bg-rose-50 text-rose-600 border border-rose-200 px-1.5 py-0.5 rounded">🍬小さな贅沢</span>` : ''}
                  </div>
                  <div class="text-[11px] text-gray-400 mt-0.5">${escapeHTML(exp.date)}${exp.isAutoAdded ? ' (固定自動)' : ''}</div>
                  ${exp.memo || exp.merchant ? `<div class="text-xs text-gray-500 mt-0.5 truncate">${escapeHTML(exp.memo || exp.merchant)}</div>` : ''}
                </div>
              </div>
              <div class="flex items-center shrink-0">
                <span class="font-extrabold text-sm ${isIncome ? 'text-blue-600' : 'text-gray-800'} mr-2.5">${isIncome ? '+' : '-'}${formatCurrency(exp.amount)}</span>
                <button class="edit-exp-btn text-gray-300 hover:text-blue-500 p-1" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}" aria-label="編集"><i data-lucide="edit-2" class="w-4 h-4 pointer-events-none"></i></button>
                <button class="del-exp-btn text-gray-300 hover:text-rose-500 p-1" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}" aria-label="削除"><i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i></button>
              </div>
            </article>`;
          })
          .join('') +
        `</div>`;

  return `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-base font-extrabold text-gray-800">${cycle.label}の履歴</h2>
      <div class="flex items-center gap-1.5">
        <button id="export-md-btn" class="text-slate-700 text-xs flex items-center font-bold bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg">
          <i data-lucide="file-text" class="w-3.5 h-3.5 mr-1"></i>.md出力
        </button>
        <button id="export-csv-btn" class="text-emerald-700 text-xs flex items-center font-bold bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 rounded-lg">
          <i data-lucide="download" class="w-3.5 h-3.5 mr-1"></i>CSV
        </button>
      </div>
    </div>

    <section class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 mb-4 text-center" aria-label="月間サマリー">
      <div class="grid grid-cols-3 gap-2 mb-1">
        <div><div class="text-[11px] text-gray-500">支出合計</div><div class="text-lg font-black text-gray-800">${formatCurrency(totalExpense)}</div></div>
        <div><div class="text-[11px] text-gray-500">収入合計</div><div class="text-lg font-black text-blue-600">${formatCurrency(totalIncome)}</div></div>
        <div><div class="text-[11px] text-rose-500">小さな贅沢</div><div class="text-lg font-black text-rose-600">${formatCurrency(summary.smallTreats.cycleTotal)}</div></div>
      </div>
      ${subtotalsHTML}
    </section>

    <h3 class="text-xs font-bold text-gray-500 mb-2">明細一覧（${sortedExpenses.length}件）</h3>
    ${listHTML}
  `;
};
