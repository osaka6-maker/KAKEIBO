import { escapeHTML, formatCurrency, getCycle } from './cycle.js';
import { MONTHLY_REDUCTION_GOAL } from './config.js';

export const renderYearlyHTML = ({
  appData,
  summary,
  yearlyState,
  includeFixedCostsInChart
}) => {
  const { allExpenses, historical, defense } = summary;
  const targetYear = yearlyState.year;
  const subTab = yearlyState.subTab || 'trend';

  // Aggregate 1..12 months of targetYear
  const monthsData = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    variable: 0,
    fixed: 0,
    income: 0,
    itemsByGroup: {}
  }));

  const catToGroup = {};
  appData.categories.forEach((c) => {
    catToGroup[c.id] = c.groupId || 'g3';
  });

  const catYearTotals = {};
  const activeVarMonths = new Set();

  allExpenses.forEach((e) => {
    if (e.is_deleted || !e.date) return;
    const c = getCycle(e.date);
    if (c.year !== targetYear) return;
    const mObj = monthsData[c.month - 1];
    if (!mObj) return;
    const amt = Number(e.amount) || 0;

    if (e.type === 'income') {
      mObj.income += amt;
    } else if (e.type === 'fixed') {
      mObj.fixed += amt;
      mObj.itemsByGroup.fixed = (mObj.itemsByGroup.fixed || 0) + amt;
    } else {
      mObj.variable += amt;
      activeVarMonths.add(c.month);
      const grp = catToGroup[e.categoryId] || 'g3';
      mObj.itemsByGroup[grp] = (mObj.itemsByGroup[grp] || 0) + amt;
      catYearTotals[e.categoryId] = (catYearTotals[e.categoryId] || 0) + amt;
    }
  });

  const specialInYear = (appData.specialTransactions || [])
    .filter((t) => Number(t.year) === targetYear || !t.year)
    .sort((a, b) => a.month - b.month);

  const salaryInYear = (defense.salaryRecords || [])
    .filter((r) => String(r.monthKey || '').startsWith(`${targetYear}-`))
    .sort((a, b) => String(b.monthKey).localeCompare(String(a.monthKey)));

  const yearVariableTotal = monthsData.reduce((s, m) => s + m.variable, 0);
  const yearFixedTotal = monthsData.reduce((s, m) => s + m.fixed, 0);
  const yearSpecialExp = specialInYear.filter((t) => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const yearSpecialInc = specialInYear.filter((t) => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const yearTotalOut = yearVariableTotal + yearFixedTotal + yearSpecialExp;

  const yearRecordedBaseSalary = salaryInYear.reduce((s, r) => s + (Number(r.baseNet) || 0), 0);
  const yearRecordedOvertime = salaryInYear.reduce(
    (s, r) => s + (Number(r.overtimeNet) || 0) + (Number(r.bonusNet) || 0),
    0
  );
  const estimatedAnnualBase = yearRecordedBaseSalary > 0 ? yearRecordedBaseSalary : defense.baseSalaryNet * 12;

  const getGroupInfo = (grpId) => {
    if (grpId === 'fixed') return { name: '固定費', color: 'bg-rose-500' };
    if (appData.chartGroups?.[grpId]) return appData.chartGroups[grpId];
    return { name: 'その他', color: 'bg-gray-400' };
  };

  // --- Sub-tab 1: Monthly Trend Chart & Cards ---
  const renderTrendSubTab = () => {
    const bars = monthsData.map((m) => ({
      ...m,
      chartTotal: includeFixedCostsInChart ? m.variable + m.fixed : m.variable
    }));
    const avgLineVal = includeFixedCostsInChart
      ? historical.avgMonthlyVariable + defense.effectiveFixed
      : historical.avgMonthlyVariable;
    const goalLineVal = Math.max(0, avgLineVal - MONTHLY_REDUCTION_GOAL);
    const maxVal = Math.max(10000, ...bars.map((b) => b.chartTotal), avgLineVal);

    const avgLineBottomPct = avgLineVal > 0 ? Math.min(96, (avgLineVal / maxVal) * 100) : 0;
    const goalLineBottomPct = goalLineVal > 0 ? Math.min(96, (goalLineVal / maxVal) * 100) : 0;

    const chartBarsHTML = bars
      .map((m) => {
        const heightPct = m.chartTotal > 0 ? Math.max(3, (m.chartTotal / maxVal) * 100) : 0;
        const segments = Object.entries(m.itemsByGroup)
          .filter(([g]) => includeFixedCostsInChart || g !== 'fixed')
          .sort(([a], [b]) => {
            if (a === 'fixed') return -1;
            if (b === 'fixed') return 1;
            return appData.chartGroupOrder.indexOf(a) - appData.chartGroupOrder.indexOf(b);
          })
          .map(([grpId, amt]) => {
            const info = getGroupInfo(grpId);
            return `<div class="w-full ${info.color}" style="height: ${(amt / Math.max(1, m.chartTotal)) * 100}%"></div>`;
          })
          .join('');

        return `
          <button type="button" class="yearly-month-bar flex flex-col items-center justify-end h-full flex-1 min-w-[24px] group focus:outline-none" data-year="${targetYear}" data-month="${m.month}">
            <span class="text-[8px] font-bold text-gray-500 mb-1 leading-none">${m.chartTotal > 0 ? `${Math.round(m.chartTotal / 1000)}k` : ''}</span>
            <div class="w-full max-w-[20px] flex-1 flex items-end">
              <div class="w-full flex flex-col-reverse rounded-t-md overflow-hidden group-hover:ring-2 group-hover:ring-slate-800 transition-all ${m.chartTotal === 0 ? 'bg-gray-100 h-1' : ''}" style="${m.chartTotal > 0 ? `height: ${heightPct}%;` : ''}">
                ${segments}
              </div>
            </div>
            <span class="text-[10px] font-bold text-gray-600 mt-1.5">${m.month}</span>
          </button>`;
      })
      .join('');

    const monthCardsHTML = bars
      .filter((m) => m.variable > 0 || m.fixed > 0)
      .reverse()
      .map((m) => {
        const beatGoal = historical.avgMonthlyVariable > 0 && m.variable <= summary.goalBaseBudget;
        const withinBase = defense.zeroOvertimeHardCeiling > 0 && m.variable <= defense.zeroOvertimeHardCeiling;
        return `
          <div class="bg-white p-3 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-2">
            <div>
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-black text-gray-800">${targetYear}年${m.month}月度</span>
                ${beatGoal ? `<span class="text-[9px] font-bold bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full">🎯 -1万達成</span>` : ''}
                ${withinBase ? `<span class="text-[9px] font-bold bg-sky-100 text-sky-700 px-1.5 py-0.5 rounded-full">💪 基本給内</span>` : ''}
              </div>
              <div class="text-[11px] text-gray-500 mt-0.5">
                変動 <strong class="text-gray-800">${formatCurrency(m.variable)}</strong> ・ 固定 ${formatCurrency(m.fixed)}
              </div>
            </div>
            <button type="button" class="jump-cycle-history-btn text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 rounded-lg shrink-0" data-year="${targetYear}" data-month="${m.month}">
              明細 →
            </button>
          </div>`;
      })
      .join('');

    return `
      <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-extrabold text-gray-800">12ヶ月支出グラフ（タップで明細へ）</h3>
          <label class="inline-flex items-center cursor-pointer text-[11px] font-bold text-gray-500 gap-1.5">
            <input type="checkbox" id="toggle-fixed-chart" class="rounded text-emerald-600" ${includeFixedCostsInChart ? 'checked' : ''}>
            固定費込
          </label>
        </div>

        <div class="relative h-52 pt-4 pb-1 px-1 flex items-end gap-1">
          ${
            avgLineVal > 0
              ? `<div class="absolute left-0 right-0 border-t border-dashed border-slate-400 pointer-events-none z-10 flex justify-end" style="bottom: calc(${avgLineBottomPct}% + 22px)">
                   <span class="text-[9px] font-bold bg-slate-100 text-slate-600 px-1 rounded -mt-2.5">平均 ${Math.round(avgLineVal / 1000)}k</span>
                 </div>
                 <div class="absolute left-0 right-0 border-t-2 border-dashed border-emerald-500 pointer-events-none z-10 flex justify-start" style="bottom: calc(${goalLineBottomPct}% + 22px)">
                   <span class="text-[9px] font-bold bg-emerald-50 text-emerald-700 px-1 rounded -mt-2.5">目標 ${Math.round(goalLineVal / 1000)}k</span>
                 </div>`
              : ''
          }
          ${chartBarsHTML}
        </div>
      </section>

      <div class="space-y-2">
        ${monthCardsHTML || '<div class="text-center text-xs text-gray-400 py-6">この年の記録はまだありません</div>'}
      </div>
    `;
  };

  // --- Sub-tab 2: Category Monthly Average + Annual Leak View ---
  const renderCategoryAvgSubTab = () => {
    const divBy = Math.max(1, activeVarMonths.size);
    const list = appData.categories
      .filter((c) => c.type === 'variable')
      .map((c) => {
        const yearSum = catYearTotals[c.id] || 0;
        const avg = Math.round(yearSum / divBy);
        return { ...c, yearSum, avg, annualized: avg * 12 };
      })
      .filter((c) => c.avg > 0)
      .sort((a, b) => b.avg - a.avg);

    const maxAvg = Math.max(1, ...list.map((c) => c.avg));
    const totalAvg = list.reduce((s, c) => s + c.avg, 0);

    return `
      <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3">
        <div class="flex justify-between items-center border-b pb-2">
          <div>
            <h3 class="text-xs font-extrabold text-gray-800">${targetYear}年 変動費カテゴリ月平均</h3>
            <p class="text-[10px] text-gray-400">稼働${divBy}ヶ月で算出（年間換算も同時表示）</p>
          </div>
          <div class="text-right">
            <div class="text-[10px] text-gray-400">月平均合計</div>
            <div class="text-sm font-black text-gray-900">${formatCurrency(totalAvg)}</div>
          </div>
        </div>
        <div class="space-y-3">
          ${
            list.length
              ? list
                  .map((c) => {
                    const barW = Math.max(4, Math.round((c.avg / maxAvg) * 100));
                    const isLeak = c.name.includes('コンビニ') || c.name.includes('外食') || c.name.includes('お菓子');
                    return `
                    <div>
                      <div class="flex justify-between items-baseline text-xs mb-1">
                        <span class="font-bold text-gray-800">${escapeHTML(c.name)} ${isLeak ? '<span class="text-[9px] bg-rose-100 text-rose-600 px-1.5 py-0.5 rounded-full ml-1">削減候補</span>' : ''}</span>
                        <span><strong class="text-gray-900">${formatCurrency(c.avg)}</strong><span class="text-[10px] text-gray-400"> /月 (年${formatCurrency(c.annualized)})</span></span>
                      </div>
                      <div class="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                        <div class="h-full ${isLeak ? 'bg-rose-500' : 'bg-emerald-500'} rounded-full" style="width: ${barW}%"></div>
                      </div>
                    </div>`;
                  })
                  .join('')
              : '<div class="text-center text-xs text-gray-400 py-6">集計データがありません</div>'
          }
        </div>
      </section>
    `;
  };

  // --- Sub-tab 3: Base Salary Only & Overtime Sanctuary Management ---
  const renderIncomeSubTab = () => {
    const salaryRows = salaryInYear
      .map(
        (r) => `
        <div class="p-3 bg-gray-50 rounded-xl flex items-center justify-between gap-2 text-xs border border-gray-100">
          <div>
            <div class="font-extrabold text-gray-800">${escapeHTML(r.monthKey)} 給料日</div>
            <div class="text-[11px] text-gray-500 mt-0.5">
              基本給 <strong class="text-slate-800">${formatCurrency(r.baseNet)}</strong> ／ 残業・手当 <strong class="text-emerald-700">+${formatCurrency((r.overtimeNet || 0) + (r.bonusNet || 0))}</strong>
            </div>
            ${r.note ? `<div class="text-[10px] text-gray-400 mt-0.5">${escapeHTML(r.note)}</div>` : ''}
          </div>
          <button type="button" class="del-salary-record-btn text-gray-400 hover:text-rose-500 p-1" data-id="${escapeHTML(r.id)}">
            <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
          </button>
        </div>`
      )
      .join('');

    return `
      <!-- 1ヶ月分前払いバッファ（脱・クレカ見込み買い進捗） -->
      <section class="bg-gradient-to-br from-slate-900 to-emerald-950 text-white rounded-2xl p-4 shadow-sm space-y-2.5">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
            <i data-lucide="vault" class="w-4 h-4"></i>脱・クレカ見込み買い「1ヶ月バッファ」
          </h3>
          <span class="text-xs font-black text-emerald-200">${defense.bufferProgressPct}%</span>
        </div>
        <p class="text-[11px] text-slate-300 leading-relaxed">
          残業代を生活費に混ぜずここへ隔離。1ヶ月分（${formatCurrency(defense.overtimeBufferTarget)}）貯まれば「すでに手元にある先月の基本給だけで暮らす」完全前払い生活へ卒業できます！
        </p>
        <div class="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
          <div class="h-full bg-emerald-400 rounded-full transition-all" style="width: ${defense.bufferProgressPct}%"></div>
        </div>
        <div class="flex justify-between text-[11px] font-bold">
          <span>残業聖域 累計: ${formatCurrency(defense.totalOvertimeSaved)}</span>
          <span>目標: ${formatCurrency(defense.overtimeBufferTarget)}</span>
        </div>
      </section>

      <!-- 基本給オンリー防衛設定（インライン編集） -->
      <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3">
        <h3 class="text-xs font-extrabold text-gray-800 border-b pb-2">基本給オンリー防衛ライン設定</h3>
        <form id="income-profile-form" class="space-y-2.5">
          <div>
            <label class="block text-[11px] font-bold text-gray-600 mb-1">残業ゼロ時の基本給手取り（毎月絶対下回らない額）</label>
            <input type="number" id="prof-base-salary" value="${defense.baseSalaryNet}" class="w-full p-2.5 border rounded-xl text-sm font-bold bg-gray-50" required />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] font-bold text-gray-600 mb-1">先取り貯蓄（月額）</label>
              <input type="number" id="prof-preemptive-savings" value="${defense.preemptiveSavings}" class="w-full p-2.5 border rounded-xl text-sm font-bold bg-gray-50" required />
            </div>
            <div>
              <label class="block text-[11px] font-bold text-gray-600 mb-1">前払いバッファ目標</label>
              <input type="number" id="prof-buffer-target" value="${defense.overtimeBufferTarget}" class="w-full p-2.5 border rounded-xl text-sm font-bold bg-gray-50" required />
            </div>
          </div>
          <div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100 text-[11px] text-emerald-900">
            自動算出された<strong>残業ゼロ変動費上限</strong>：<strong>${formatCurrency(defense.baseSalaryLivingCap)} / 月</strong>
            <span class="block text-[10px] text-emerald-700 mt-0.5">（基本給 ${formatCurrency(defense.baseSalaryNet)} − 固定費 ${formatCurrency(defense.effectiveFixed)} − 先取り貯蓄 ${formatCurrency(defense.preemptiveSavings)}）</span>
          </div>
          <button type="submit" class="w-full bg-slate-900 text-white py-2.5 rounded-xl text-xs font-bold">防衛ラインを保存</button>
        </form>
      </section>

      <!-- 毎月の給料実績（基本給 vs 残業代） -->
      <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3">
        <div class="flex items-center justify-between border-b pb-2">
          <h3 class="text-xs font-extrabold text-gray-800">${targetYear}年 給料実績（基本給 / 残業代分離）</h3>
          <button type="button" id="open-salary-modal-btn" class="bg-emerald-600 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg">＋ 給料を追加</button>
        </div>
        <div class="space-y-2">
          ${salaryRows || '<div class="text-center text-xs text-gray-400 py-4">まだ給料実績がありません。「＋ 給料を追加」から記録しましょう。</div>'}
        </div>
      </section>
    `;
  };

  // --- Sub-tab 4: Fixed Costs & Special Transactions (Inline Editable!) ---
  const renderSpecialFixedSubTab = () => {
    const fixedTotalMonth = (appData.fixedCosts || []).reduce((s, fc) => s + (Number(fc.amount) || 0), 0);
    return `
      <!-- 特別収支（その場で追加・編集・削除） -->
      <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3">
        <header class="flex items-center justify-between border-b pb-2">
          <h3 class="text-xs font-extrabold text-gray-800">${targetYear}年 特別収支（ボーナス・車検・旅行等）</h3>
          <span class="text-[11px] font-bold text-gray-500">収支 ${formatCurrency(yearSpecialInc - yearSpecialExp)}</span>
        </header>
        <div class="space-y-2">
          ${
            specialInYear
              .map(
                (st) => `
              <div class="p-2.5 bg-gray-50 rounded-xl flex justify-between items-center gap-2 text-xs">
                <div class="flex items-center min-w-0">
                  <span class="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center font-extrabold text-gray-700 mr-2 shrink-0">${st.month}月</span>
                  <div class="min-w-0">
                    <div class="font-bold text-gray-800 truncate">${escapeHTML(st.name)}</div>
                    ${st.memo ? `<div class="text-[10px] text-gray-400 truncate">${escapeHTML(st.memo)}</div>` : ''}
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="font-extrabold ${st.type === 'income' ? 'text-blue-600' : 'text-rose-600'}">${st.type === 'income' ? '+' : '-'}${formatCurrency(st.amount)}</span>
                  <button type="button" class="edit-special-btn text-gray-400 hover:text-blue-500 p-1" data-id="${st.id}"><i data-lucide="edit-2" class="w-3.5 h-3.5 pointer-events-none"></i></button>
                  <button type="button" class="del-special-btn text-gray-400 hover:text-rose-500 p-1" data-id="${st.id}"><i data-lucide="trash-2" class="w-3.5 h-3.5 pointer-events-none"></i></button>
                </div>
              </div>`
              )
              .join('') || '<div class="text-center text-xs text-gray-400 py-3">登録されていません</div>'
          }
        </div>
        <form id="add-special-form" class="p-3 bg-blue-50/70 rounded-xl border border-blue-100 space-y-2">
          <div class="text-[11px] font-extrabold text-blue-900">＋ ${targetYear}年の特別収支を追加</div>
          <input type="hidden" id="st-year" value="${targetYear}">
          <div class="grid grid-cols-3 gap-2">
            <select id="st-month" class="p-2 border rounded-lg text-xs bg-white">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}月</option>`).join('')}</select>
            <select id="st-type" class="p-2 border rounded-lg text-xs bg-white"><option value="expense">特別支出</option><option value="income">特別収入</option></select>
            <input type="number" id="st-amount" placeholder="金額" class="p-2 border rounded-lg text-xs bg-white font-bold" required />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <input type="text" id="st-name" placeholder="項目名（例: 車検・賞与）" class="p-2 border rounded-lg text-xs bg-white" required />
            <input type="text" id="st-memo" placeholder="メモ（任意）" class="p-2 border rounded-lg text-xs bg-white" />
          </div>
          <button type="submit" class="w-full bg-blue-600 text-white py-2 rounded-lg text-xs font-bold">特別収支を追加</button>
        </form>
      </section>

      <!-- 固定費一覧（その場で追加・削除） -->
      <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3">
        <header class="flex items-center justify-between border-b pb-2">
          <h3 class="text-xs font-extrabold text-gray-800">毎月の固定費</h3>
          <span class="text-xs font-black text-gray-800">月${formatCurrency(fixedTotalMonth)}（年${formatCurrency(fixedTotalMonth * 12)}）</span>
        </header>
        <div class="space-y-1.5">
          ${(appData.fixedCosts || [])
            .map(
              (fc) => `
            <div class="p-2.5 bg-gray-50 rounded-xl flex justify-between items-center text-xs">
              <div><span class="font-bold text-gray-800">${escapeHTML(fc.name)}</span> <span class="text-[10px] text-gray-400">(${fc.withdrawalDay === 99 ? '月末' : fc.withdrawalDay + '日'})</span></div>
              <div class="flex items-center gap-2">
                <span class="font-bold text-gray-800">${formatCurrency(fc.amount)}</span>
                <button type="button" class="del-fixed-btn text-gray-400 hover:text-rose-500" data-id="${fc.id}"><i data-lucide="trash-2" class="w-3.5 h-3.5 pointer-events-none"></i></button>
              </div>
            </div>`
            )
            .join('') || '<div class="text-center text-xs text-gray-400 py-3">固定費なし</div>'}
        </div>
        <form id="add-fixed-form" class="p-3 bg-emerald-50/70 rounded-xl border border-emerald-100 space-y-2">
          <div class="text-[11px] font-extrabold text-emerald-900">＋ 固定費を追加</div>
          <div class="grid grid-cols-3 gap-2">
            <input type="text" id="new-fixed-name" placeholder="固定費名" class="p-2 border rounded-lg text-xs bg-white" required />
            <input type="number" id="new-fixed-amount" placeholder="月額" class="p-2 border rounded-lg text-xs bg-white font-bold" required />
            <select id="new-fixed-day" class="p-2 border rounded-lg text-xs bg-white" required>
              <option value="25">25日</option>
              ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}日</option>`).join('')}
              <option value="99">月末</option>
            </select>
          </div>
          <button type="submit" class="w-full bg-emerald-600 text-white py-2 rounded-lg text-xs font-bold">固定費を追加</button>
        </form>
      </section>
    `;
  };

  const tabs = [
    { id: 'trend', label: '📈 月別推移' },
    { id: 'category', label: '📊 カテゴリ平均' },
    { id: 'income', label: '💴 収入・残業' },
    { id: 'special', label: '📅 固定・特別' }
  ];

  return `
    <!-- Year Switcher + Annual Executive Summary -->
    <section class="bg-slate-900 text-white rounded-3xl p-4 shadow-md space-y-3">
      <div class="flex items-center justify-between">
        <button type="button" class="yearly-year-btn bg-white/10 hover:bg-white/20 p-2 rounded-xl" data-delta="-1" aria-label="前年">
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
        </button>
        <div class="text-center">
          <div class="text-lg font-black tracking-tight">${targetYear}年 サマリー</div>
          <div class="text-[10px] text-emerald-300 font-bold">−1万円/月 ＝ 年間12万円削減ミッション</div>
        </div>
        <button type="button" class="yearly-year-btn bg-white/10 hover:bg-white/20 p-2 rounded-xl" data-delta="1" aria-label="翌年">
          <i data-lucide="chevron-right" class="w-4 h-4"></i>
        </button>
      </div>

      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="bg-white/10 rounded-xl p-2">
          <div class="text-[10px] text-slate-300">年間支出計</div>
          <div class="text-xs font-black mt-0.5">${formatCurrency(yearTotalOut)}</div>
        </div>
        <div class="bg-white/10 rounded-xl p-2">
          <div class="text-[10px] text-slate-300">基本給ベース収入</div>
          <div class="text-xs font-black text-sky-300 mt-0.5">${formatCurrency(estimatedAnnualBase)}</div>
        </div>
        <div class="bg-emerald-500/20 border border-emerald-400/30 rounded-xl p-2">
          <div class="text-[10px] text-emerald-200">残業聖域(貯蓄)</div>
          <div class="text-xs font-black text-emerald-300 mt-0.5">+${formatCurrency(yearRecordedOvertime)}</div>
        </div>
      </div>
    </section>

    <!-- Segmented Sub-tabs -->
    <div class="grid grid-cols-4 gap-1 bg-gray-200/80 p-1 rounded-2xl">
      ${tabs
        .map(
          (t) => `
        <button type="button" class="yearly-subtab-btn py-2 px-1 rounded-xl text-[10px] font-extrabold transition-all ${
          subTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
        }" data-subtab="${t.id}">${t.label}</button>`
        )
        .join('')}
    </div>

    <!-- Active Sub-tab Content -->
    ${
      subTab === 'trend'
        ? renderTrendSubTab()
        : subTab === 'category'
          ? renderCategoryAvgSubTab()
          : subTab === 'income'
            ? renderIncomeSubTab()
            : renderSpecialFixedSubTab()
    }
  `;
};
