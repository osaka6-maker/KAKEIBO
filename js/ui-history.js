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
    if (diff === 0) return `<span class="num text-xs text-[#9CA3AF] ml-2">±0</span>`;
    const signStr = diff > 0 ? '+' : '-';
    const color = diff > 0 ? 'text-red-600' : 'text-[#0A6C3B]';
    return `<span class="num text-xs ${color} ml-2 font-medium">${signStr}${formatCurrency(Math.abs(diff))}</span>`;
  };

  const sortedExpenses = [...cycleExpenses].sort((a, b) => parseLocalDate(b.date) - parseLocalDate(a.date));
  const totalExpense = sortedExpenses.filter((e) => e.type !== 'income').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const totalIncome = sortedExpenses.filter((e) => e.type === 'income').reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const validCatIds = new Set((appData.categories || []).filter((c) => c.type === 'variable').map((c) => String(c.id)));
  const unassignedInCycleCount = sortedExpenses.filter(
    (e) => !e.is_deleted && e.type !== 'fixed' && e.type !== 'income' && !validCatIds.has(String(e.categoryId ?? 'unassigned'))
  ).length;
  const unassignedAllCount = allExpenses.filter(
    (e) => !e.is_deleted && e.type !== 'fixed' && e.type !== 'income' && !validCatIds.has(String(e.categoryId ?? 'unassigned'))
  ).length;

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
      ? `<div class="p-10 text-center text-sm text-[#6B7280]">この期間の明細はまだありません</div>`
      : groupedByDate
          .map(
            (grp) => `
          <div class="bg-[#F7F8FA] px-5 py-2 flex items-center justify-between">
            <span class="text-xs font-semibold text-[#6B7280]">${escapeHTML(formatDateJapanese(grp.date))}</span>
            <span class="num text-xs font-medium text-[#6B7280]">-${formatCurrency(grp.dayTotal)}</span>
          </div>
          <div class="divide-y divide-[#F1F3F5]">
            ${grp.items
              .map((exp) => {
                const isIncome = exp.type === 'income';
                const catName =
                  exp.type === 'fixed'
                    ? exp.name || getCategoryName(exp.categoryId)
                    : getCategoryName(exp.categoryId);
                const style = getCategoryStyle(exp.categoryId, catName, exp.type);
                const label = cleanTitle(exp.memo || exp.merchant) || catName;
                const catHTML = style.isUnassigned
                  ? `<span class="text-xs text-[#9CA3AF]">${escapeHTML(catName)}</span>`
                  : `<span class="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563]"><span class="w-2 h-2 rounded-full shrink-0" style="background:${style.bar}"></span>${escapeHTML(catName)}</span>`;

                return `
                  <button type="button" class="edit-exp-btn w-full text-left px-5 py-3.5 hover:bg-[#F7F8FA] active:bg-[#F1F3F5] transition-colors flex items-center justify-between gap-3" style="border-left: 3px solid ${style.bar}" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}">
                    <div class="min-w-0 flex-1">
                      <div class="text-sm font-semibold text-[#111827] truncate">${escapeHTML(label)}</div>
                      <div class="mt-1">${catHTML}</div>
                    </div>
                    <span class="num text-[15px] font-semibold shrink-0 ${isIncome ? 'text-blue-600' : 'text-[#111827]'}">
                      ${isIncome ? '+' : '-'}${formatCurrency(exp.amount)}
                    </span>
                  </button>`;
              })
              .join('')}
          </div>`
          )
          .join('');

  return `
    <!-- Slim Monthly Summary + Auto-Classify + Export -->
    <section class="card-surface p-5 space-y-4">
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-baseline gap-4">
          <div>
            <div class="text-xs text-[#6B7280]">変動費</div>
            <div class="num text-2xl font-bold text-[#111827] mt-0.5">${formatCurrency(totalVariable)}</div>
          </div>
          <div class="pl-4 border-l border-[#F1F3F5]">
            <div class="text-xs text-[#6B7280]">支出計</div>
            <div class="num text-base font-semibold text-[#4B5563] mt-0.5">${formatCurrency(totalExpense)}</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" id="export-md-btn" class="text-xs font-medium text-[#4B5563] bg-[#F7F8FA] hover:bg-[#ECEFF3] px-2.5 py-1.5 rounded-lg">MD</button>
          <button type="button" id="export-csv-btn" class="text-xs font-medium text-[#4B5563] bg-[#F7F8FA] hover:bg-[#ECEFF3] px-2.5 py-1.5 rounded-lg">CSV</button>
        </div>
      </div>

      ${
        unassignedAllCount > 0
          ? `<button type="button" id="open-auto-classify-btn" class="w-full bg-[#EFF7F2] hover:bg-[#E2F2E8] text-[#0A6C3B] rounded-xl px-4 py-3 flex items-center justify-between gap-2 transition-colors">
              <span class="inline-flex items-center gap-2 text-sm font-semibold">
                <i data-lucide="wand-2" class="w-4 h-4"></i>
                <span>未分類を過去履歴から自動分類</span>
              </span>
              <span class="num text-xs font-semibold shrink-0">${unassignedInCycleCount > 0 ? `今月${unassignedInCycleCount}件` : `全期間${unassignedAllCount}件`}</span>
            </button>`
          : ''
      }

      ${
        sortedVariable.length
          ? `<details class="group pt-3 border-t border-[#F1F3F5]">
              <summary class="flex items-center justify-between cursor-pointer text-xs font-semibold text-[#6B7280]">
                <span>カテゴリ別小計（前月比）</span>
                <i data-lucide="chevron-down" class="w-4 h-4 text-[#9CA3AF] transition-transform group-open:rotate-180"></i>
              </summary>
              <div class="mt-3 space-y-2">
                <div class="flex justify-between items-center text-sm font-bold text-[#111827] pb-2 border-b border-[#F1F3F5]">
                  <span>変動費 計</span>
                  <div class="flex items-center"><span class="num">${formatCurrency(totalVariable)}</span>${getDiffHTML(totalVariable, prevTotalVariable)}</div>
                </div>
                ${sortedVariable
                  .map((cat) => {
                    const cName = getCategoryName(cat.id);
                    const cStyle = getCategoryStyle(cat.id, cName, 'variable');
                    return `
                  <div class="flex justify-between items-center text-sm py-0.5">
                    <span class="flex items-center gap-2 text-[#374151]">
                      ${cStyle.isUnassigned ? `<span class="w-2.5 h-2.5 rounded-full border border-[#D1D5DB] inline-block shrink-0"></span>` : `<span class="w-2.5 h-2.5 rounded-full inline-block shrink-0" style="background:${cStyle.bar}"></span>`}
                      <span>${cName}</span>
                    </span>
                    <div class="flex items-center"><span class="num font-semibold text-[#111827]">${formatCurrency(cat.amount)}</span>${getDiffHTML(cat.amount, prevCategoryTotals[cat.id] || 0)}</div>
                  </div>`;
                  })
                  .join('')}
                ${totalFixed > 0 ? `<div class="pt-2 mt-1 border-t border-[#F1F3F5] flex justify-between text-xs text-[#6B7280]"><span>固定費 計</span><span class="num">${formatCurrency(totalFixed)}</span></div>` : ''}
                ${totalIncome > 0 ? `<div class="flex justify-between text-xs text-blue-600 font-semibold"><span>臨時収入 計</span><span class="num">+${formatCurrency(totalIncome)}</span></div>` : ''}
              </div>
            </details>`
          : ''
      }
    </section>

    <!-- Single Continuous Bank Ledger Sheet -->
    <section class="card-surface overflow-hidden" aria-label="明細一覧">
      ${ledgerSectionsHTML}
    </section>
  `;
};
