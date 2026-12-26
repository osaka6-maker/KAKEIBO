import { computeHistoricalVariableAverage, escapeHTML, formatCurrency, getCycle } from './cycle.js';
import { MONTHLY_REDUCTION_GOAL } from './config.js';

export const renderYearlyHTML = ({ appData, summary, yearlyState, includeFixedCostsInChart }) => {
  const { allExpenses, defense } = summary;
  const targetYear = yearlyState.year;
  const subTab = yearlyState.subTab || 'trend';

  const avgConfig = appData?.v2Settings?.averageConfig || {};
  // Accurate completed-month statistical analysis (for targetYear AND overall)
  const yearAvgStats = computeHistoricalVariableAverage(allExpenses, getCycle(new Date()), {
    manualExcludeCycles: avgConfig.excludeCycles || [],
    manualIncludeCycles: avgConfig.includeCycles || [],
    yearFilter: targetYear
  });

  // 12-month aggregates for targetYear
  const monthsData = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    key: `${targetYear}-${String(idx + 1).padStart(2, '0')}`,
    variable: 0,
    fixed: 0,
    txCount: 0
  }));

  allExpenses.forEach((e) => {
    if (e.is_deleted || !e.date) return;
    const c = getCycle(e.date);
    if (c.year !== targetYear) return;
    const mObj = monthsData[c.month - 1];
    if (!mObj) return;
    const amt = Number(e.amount) || 0;
    if (e.type === 'fixed') mObj.fixed += amt;
    else if (e.type !== 'income') {
      mObj.variable += amt;
      mObj.txCount += 1;
    }
  });

  const specialInYear = (appData.specialTransactions || [])
    .filter((t) => Number(t.year) === targetYear || !t.year)
    .sort((a, b) => a.month - b.month);

  const salaryInYear = (defense.salaryRecords || [])
    .filter((r) => String(r.monthKey || '').startsWith(`${targetYear}-`))
    .sort((a, b) => String(b.monthKey).localeCompare(String(a.monthKey)));

  const yearVarTotal = monthsData.reduce((s, m) => s + m.variable, 0);
  const yearFixedTotal = monthsData.reduce((s, m) => s + m.fixed, 0);
  const yearSpecialExp = specialInYear.filter((t) => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const yearSpecialInc = specialInYear.filter((t) => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const yearTotalOut = yearVarTotal + yearFixedTotal + yearSpecialExp;
  const yearRecordedOvertime = salaryInYear.reduce(
    (s, r) => s + (Number(r.overtimeNet) || 0) + (Number(r.bonusNet) || 0),
    0
  );

  const validKeysSet = new Set(yearAvgStats.validCycles.map((c) => c.key));
  const excludedMap = new Map(yearAvgStats.excludedCycles.map((c) => [c.key, c]));

  const validMonthsSummary =
    yearAvgStats.validCycles.length > 0
      ? `${yearAvgStats.validCycles.map((c) => `${c.month}月`).join('・')}（${yearAvgStats.validCycles.length}ヶ月）`
      : '集計対象月なし';

  // --- Sub-tab 1: Monthly Trend (Crisp Responsive SVG Line Chart + Month List) ---
  const renderTrendSubTab = () => {
    const activeMonths = monthsData.filter((m) => m.variable > 0 || m.fixed > 0);
    const plotted = activeMonths.map((m) => ({
      ...m,
      val: includeFixedCostsInChart ? m.variable + m.fixed : m.variable,
      excluded: excludedMap.get(m.key)
    }));

    const avgVal = includeFixedCostsInChart
      ? yearAvgStats.avgMonthlyVariable + defense.effectiveFixed
      : yearAvgStats.avgMonthlyVariable;
    const goalVal = Math.max(0, avgVal - MONTHLY_REDUCTION_GOAL);

    let lineChartSVG = '';
    if (plotted.length >= 2) {
      const W = 340;
      const H = 210;
      const padL = 42;
      const padR = 18;
      const padT = 26;
      const padB = 30;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      const vals = plotted.map((p) => p.val);
      const maxY = Math.max(10000, ...vals, avgVal) * 1.12;
      const minY = 0;

      const xFor = (i) =>
        plotted.length === 1 ? padL + plotW / 2 : padL + (i / (plotted.length - 1)) * plotW;
      const yFor = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

      const pts = plotted.map((p, i) => ({ ...p, x: xFor(i), y: yFor(p.val) }));
      const polylineStr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const areaStr = `${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ${polylineStr} ${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)}`;

      // Y-axis ticks (3 clean horizontal guide lines)
      const yTicks = [0, Math.round(maxY / 2 / 10000) * 10000, Math.round((maxY * 0.9) / 10000) * 10000];
      const gridLinesSVG = yTicks
        .map((tv) => {
          const y = yFor(tv);
          return `
            <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>
            <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#64748b">${tv === 0 ? '0' : `${Math.round(tv / 10000)}万`}</text>
          `;
        })
        .join('');

      const refLinesSVG =
        avgVal > 0
          ? `
            <line x1="${padL}" y1="${yFor(avgVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(avgVal).toFixed(1)}" stroke="#64748b" stroke-width="1.4" stroke-dasharray="4 3"/>
            <text x="${W - padR}" y="${(yFor(avgVal) - 5).toFixed(1)}" text-anchor="end" font-size="11" font-weight="700" fill="#475569">平均 ${(avgVal / 10000).toFixed(1)}万</text>
            <line x1="${padL}" y1="${yFor(goalVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(goalVal).toFixed(1)}" stroke="#0b6e4f" stroke-width="1.6" stroke-dasharray="5 3"/>
            <text x="${padL + 4}" y="${(yFor(goalVal) - 5).toFixed(1)}" text-anchor="start" font-size="11" font-weight="700" fill="#0b6e4f">目標 ${(goalVal / 10000).toFixed(1)}万</text>
          `
          : '';

      const dotsSVG = pts
        .map((p) => {
          const fill = p.excluded ? '#94a3b8' : p.val <= goalVal && avgVal > 0 ? '#0b6e4f' : '#0f172a';
          const shortVal = p.val >= 10000 ? `${(p.val / 10000).toFixed(1)}万` : `${Math.round(p.val / 1000)}千`;
          return `
            <g class="jump-cycle-history-btn cursor-pointer" data-year="${targetYear}" data-month="${p.month}">
              <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="${fill}" stroke="#ffffff" stroke-width="2"/>
              <text x="${p.x.toFixed(1)}" y="${(p.y - 10).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">${shortVal}</text>
              <text x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" font-weight="700" fill="#475569">${p.month}月</text>
            </g>
          `;
        })
        .join('');

      lineChartSVG = `
        <div class="pt-2">
          <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible" role="img" aria-label="${targetYear}年の月別支出折れ線グラフ">
            <defs>
              <linearGradient id="lineAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#0b6e4f" stop-opacity="0.16"/>
                <stop offset="100%" stop-color="#0b6e4f" stop-opacity="0.01"/>
              </linearGradient>
            </defs>
            ${gridLinesSVG}
            <polygon points="${areaStr}" fill="url(#lineAreaGrad)"/>
            <polyline points="${polylineStr}" fill="none" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
            ${refLinesSVG}
            ${dotsSVG}
          </svg>
        </div>
      `;
    } else if (plotted.length === 1) {
      lineChartSVG = `<div class="py-6 text-center text-sm text-slate-500">2ヶ月以上のデータが揃うと折れ線グラフが表示されます</div>`;
    } else {
      lineChartSVG = `<div class="py-8 text-center text-sm text-slate-500">${targetYear}年の支出データはまだありません</div>`;
    }

    const rowsHTML = plotted
      .slice()
      .reverse()
      .map((m) => {
        const beatGoal = !m.excluded && yearAvgStats.targetMonthlyBudget > 0 && m.variable <= yearAvgStats.targetMonthlyBudget;
        return `
          <button type="button" class="jump-cycle-history-btn w-full text-left py-3.5 border-b border-slate-100 last:border-0 hover:bg-slate-50 flex items-center justify-between gap-3" data-year="${targetYear}" data-month="${m.month}">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-[15px] font-bold text-slate-900">${m.month}月度</span>
                ${
                  m.excluded
                    ? `<span class="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">${escapeHTML(m.excluded.reason)}</span>`
                    : beatGoal
                      ? `<span class="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">-1万円達成</span>`
                      : ''
                }
              </div>
              <div class="text-xs text-slate-500 mt-0.5 num">変動 ${formatCurrency(m.variable)} · 固定 ${formatCurrency(m.fixed)}</div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <span class="num text-base font-bold text-slate-900">${formatCurrency(m.val)}</span>
              <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400"></i>
            </div>
          </button>`;
      })
      .join('');

    return `
      <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-center justify-between pb-2 border-b border-slate-100">
          <div>
            <h3 class="text-base font-bold text-slate-900">月別支出の折れ線推移</h3>
            <p class="text-xs text-slate-500 mt-0.5">点または月をタップすると明細へ移動します</p>
          </div>
          <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer shrink-0">
            <input type="checkbox" id="toggle-fixed-chart" class="w-4 h-4 rounded text-[#0b6e4f]" ${includeFixedCostsInChart ? 'checked' : ''}>
            <span>固定費込</span>
          </label>
        </div>
        ${lineChartSVG}
        <div class="pt-2 border-t border-slate-100">${rowsHTML}</div>
      </section>
    `;
  };

  // --- Sub-tab 2: Accurate Category Monthly Average ---
  const renderCategoryAvgSubTab = () => {
    const validCount = yearAvgStats.completedMonthsCount;
    const catList = [
      ...appData.categories.filter((c) => c.type === 'variable').map((c) => ({ id: String(c.id), name: c.name })),
      { id: 'unassigned', name: '未分類' }
    ]
      .map((c) => {
        const avg = yearAvgStats.categoryAvgMap[c.id] || 0;
        return { ...c, avg, annualized: avg * 12 };
      })
      .filter((c) => c.avg > 0)
      .sort((a, b) => b.avg - a.avg);

    const maxAvg = Math.max(1, ...catList.map((c) => c.avg));
    const totalAvg = catList.reduce((s, c) => s + c.avg, 0);

    // Collapsible manual cycle inclusion/exclusion editor
    const allRecordedCycles = [...yearAvgStats.validCycles, ...yearAvgStats.excludedCycles]
      .filter((c) => !c.isInProgress)
      .sort((a, b) => a.key.localeCompare(b.key));

    const toggleCyclesHTML = allRecordedCycles
      .map((c) => {
        const isIncluded = validKeysSet.has(c.key);
        return `
          <div class="py-2.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2">
            <div>
              <div class="text-sm font-bold text-slate-900">${c.month}月度 <span class="num font-normal text-slate-600 ml-1">${formatCurrency(c.total)}（${c.txCount}件）</span></div>
              ${!isIncluded && c.reason ? `<div class="text-xs text-slate-500">${escapeHTML(c.reason)}</div>` : ''}
            </div>
            <button type="button" class="toggle-avg-cycle-btn text-xs font-bold px-3 py-1.5 rounded-lg border ${
              isIncluded
                ? 'bg-[#0b6e4f] text-white border-[#0b6e4f]'
                : 'bg-white text-slate-600 border-slate-300'
            }" data-cycle-key="${escapeHTML(c.key)}" data-included="${isIncluded ? '1' : '0'}">
              ${isIncluded ? '集計中' : '除外中'}
            </button>
          </div>`;
      })
      .join('');

    return `
      <!-- Transparent Average Scope Card -->
      <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-xs font-bold text-slate-500">平均の算出対象（不完全月・進行中月を除外）</div>
            <div class="text-sm font-bold text-slate-900 mt-1">${escapeHTML(validMonthsSummary)}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="text-xs text-slate-500">変動費 月平均</div>
            <div class="num text-xl font-bold text-slate-900">${formatCurrency(totalAvg)}</div>
          </div>
        </div>

        <details class="pt-2 border-t border-slate-100">
          <summary class="text-xs font-bold text-emerald-800 cursor-pointer flex items-center justify-between">
            <span>集計対象月を手動で調整する</span>
            <i data-lucide="chevron-down" class="w-4 h-4"></i>
          </summary>
          <div class="mt-2 pt-2 border-t border-slate-100">
            ${toggleCyclesHTML || '<div class="text-xs text-slate-500 py-2">調整できる完了月がありません</div>'}
          </div>
        </details>
      </section>

      <!-- Category Monthly Average List -->
      <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
        <header class="pb-2 border-b border-slate-100">
          <h3 class="text-base font-bold text-slate-900">カテゴリ別 月平均（${validCount}ヶ月基準）</h3>
          <p class="text-xs text-slate-500 mt-0.5">すべてのカテゴリを同じ有効月数で割り、合計が月平均と一致します</p>
        </header>
        <div class="space-y-4">
          ${
            catList.length
              ? catList
                  .map((c) => {
                    const barW = Math.max(4, Math.round((c.avg / maxAvg) * 100));
                    const isFocus = c.name.includes('コンビニ') || c.name.includes('外食') || c.name.includes('お菓子');
                    return `
                    <div>
                      <div class="flex items-baseline justify-between gap-2 mb-1.5">
                        <div class="flex items-center gap-2 min-w-0">
                          <span class="text-[15px] font-bold text-slate-900 truncate">${escapeHTML(c.name)}</span>
                          ${isFocus ? `<span class="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded shrink-0">見直し候補</span>` : ''}
                        </div>
                        <div class="text-right shrink-0">
                          <span class="num text-[15px] font-bold text-slate-900">${formatCurrency(c.avg)}</span>
                          <span class="text-xs text-slate-500"> / 月</span>
                        </div>
                      </div>
                      <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div class="h-full ${isFocus ? 'bg-red-500' : 'bg-[#0b6e4f]'} rounded-full" style="width: ${barW}%"></div>
                      </div>
                      <div class="text-xs text-slate-500 text-right mt-1 num">年間換算 ${formatCurrency(c.annualized)}</div>
                    </div>`;
                  })
                  .join('')
              : `<div class="py-6 text-center text-sm text-slate-500">有効な完了月データがありません</div>`
          }
        </div>
      </section>
    `;
  };

  // --- Sub-tab 3: Base Salary Defense, Salary Records, Fixed & Special ---
  const renderIncomeAndFixedSubTab = () => {
    const fixedTotalMonth = (appData.fixedCosts || []).reduce((s, fc) => s + (Number(fc.amount) || 0), 0);

    return `
      <!-- 1-Month Advance Buffer (Escaping Credit Card Overtime Illusion) -->
      <section class="bg-slate-900 text-white rounded-2xl p-5 shadow-sm space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-bold">残業代クッション（1ヶ月前払い目標）</h3>
          <span class="num text-base font-bold text-emerald-300">${defense.bufferProgressPct}%</span>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">
          残業代を生活費へ混ぜず隔離します。1ヶ月分（${formatCurrency(defense.overtimeBufferTarget)}）貯まれば、確定済みの基本給だけで翌月を暮らせます。
        </p>
        <div class="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
          <div class="h-full bg-emerald-400 rounded-full" style="width: ${defense.bufferProgressPct}%"></div>
        </div>
        <div class="flex justify-between text-xs text-slate-200 num">
          <span>累計隔離額: ${formatCurrency(defense.totalOvertimeSaved)}</span>
          <span>目標: ${formatCurrency(defense.overtimeBufferTarget)}</span>
        </div>
      </section>

      <!-- Base Salary Defense Config -->
      <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
        <h3 class="text-base font-bold text-slate-900 pb-2 border-b border-slate-100">基本給オンリー防衛ライン</h3>
        <form id="income-profile-form" class="space-y-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1.5">残業ゼロ時の基本給手取り（月額）</label>
            <input type="number" id="prof-base-salary" value="${defense.baseSalaryNet}" class="num w-full p-3 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" required />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1.5">先取り貯蓄（月額）</label>
              <input type="number" id="prof-preemptive-savings" value="${defense.preemptiveSavings}" class="num w-full p-3 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" required />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1.5">前払いバッファ目標</label>
              <input type="number" id="prof-buffer-target" value="${defense.overtimeBufferTarget}" class="num w-full p-3 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" required />
            </div>
          </div>
          <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-950">
            残業ゼロ変動費上限：<strong class="num text-base">${formatCurrency(defense.baseSalaryLivingCap)} / 月</strong>
            <div class="text-xs text-emerald-800 mt-1 num">基本給 ${formatCurrency(defense.baseSalaryNet)} − 固定費 ${formatCurrency(defense.effectiveFixed)} − 先取り ${formatCurrency(defense.preemptiveSavings)}</div>
          </div>
          <button type="submit" class="w-full bg-slate-900 text-white py-3.5 rounded-xl text-sm font-bold">防衛ラインを保存</button>
        </form>
      </section>

      <!-- Monthly Salary Split Log -->
      <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 class="text-base font-bold text-slate-900">${targetYear}年 給料実績</h3>
          <button type="button" id="open-salary-modal-btn" class="bg-[#0b6e4f] text-white text-xs font-bold px-3.5 py-2 rounded-lg">給料を追加</button>
        </div>
        <div class="divide-y divide-slate-100">
          ${
            salaryInYear.length
              ? salaryInYear
                  .map(
                    (r) => `
                <div class="py-3 flex items-center justify-between gap-2">
                  <div>
                    <div class="text-sm font-bold text-slate-900">${escapeHTML(r.monthKey)}</div>
                    <div class="text-xs text-slate-600 mt-0.5 num">基本給 ${formatCurrency(r.baseNet)} / 残業・手当 +${formatCurrency((r.overtimeNet || 0) + (r.bonusNet || 0))}</div>
                  </div>
                  <button type="button" class="del-salary-record-btn text-slate-400 hover:text-red-600 p-2" data-id="${escapeHTML(r.id)}" aria-label="削除">
                    <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
                  </button>
                </div>`
                  )
                  .join('')
              : `<div class="py-4 text-center text-sm text-slate-500">記録がありません</div>`
          }
        </div>
      </section>

      <!-- Fixed Costs Inline -->
      <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 class="text-base font-bold text-slate-900">毎月の固定費</h3>
          <span class="num text-sm font-bold text-slate-800">月 ${formatCurrency(fixedTotalMonth)}</span>
        </div>
        <div class="divide-y divide-slate-100">
          ${(appData.fixedCosts || [])
            .map(
              (fc) => `
            <div class="py-3 flex justify-between items-center gap-2">
              <div>
                <div class="text-[15px] font-bold text-slate-900">${escapeHTML(fc.name)}</div>
                <div class="text-xs text-slate-500">${fc.withdrawalDay === 99 ? '月末' : fc.withdrawalDay + '日'}引き落とし</div>
              </div>
              <div class="flex items-center gap-2">
                <span class="num text-[15px] font-bold text-slate-900">${formatCurrency(fc.amount)}</span>
                <button type="button" class="del-fixed-btn text-slate-400 hover:text-red-600 p-2" data-id="${fc.id}" aria-label="削除">
                  <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
            </div>`
            )
            .join('') || '<div class="py-4 text-center text-sm text-slate-500">固定費なし</div>'}
        </div>
        <form id="add-fixed-form" class="pt-3 border-t border-slate-100 space-y-2.5">
          <div class="text-xs font-bold text-slate-600">固定費を追加</div>
          <input type="text" id="new-fixed-name" placeholder="固定費名（例：家賃・保険）" class="w-full p-3 border border-slate-300 rounded-xl text-sm bg-slate-50" required />
          <div class="grid grid-cols-2 gap-2.5">
            <input type="number" id="new-fixed-amount" placeholder="月額" class="num p-3 border border-slate-300 rounded-xl text-sm font-bold bg-slate-50" required />
            <select id="new-fixed-day" class="p-3 border border-slate-300 rounded-xl text-sm bg-slate-50" required>
              <option value="25">25日引落</option>
              ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}日引落</option>`).join('')}
              <option value="99">月末引落</option>
            </select>
          </div>
          <button type="submit" class="w-full bg-slate-900 text-white py-3 rounded-xl text-sm font-bold">固定費を追加</button>
        </form>
      </section>

      <!-- Special Transactions Inline -->
      <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
        <div class="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 class="text-base font-bold text-slate-900">${targetYear}年 特別収支</h3>
          <span class="num text-sm font-bold text-slate-700">差引 ${formatCurrency(yearSpecialInc - yearSpecialExp)}</span>
        </div>
        <div class="divide-y divide-slate-100">
          ${
            specialInYear
              .map(
                (st) => `
              <div class="py-3 flex justify-between items-center gap-2">
                <div class="min-w-0">
                  <div class="text-[15px] font-bold text-slate-900 truncate">${st.month}月  ${escapeHTML(st.name)}</div>
                  ${st.memo ? `<div class="text-xs text-slate-500 truncate">${escapeHTML(st.memo)}</div>` : ''}
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <span class="num text-[15px] font-bold ${st.type === 'income' ? 'text-blue-700' : 'text-red-700'} mr-1">${st.type === 'income' ? '+' : '-'}${formatCurrency(st.amount)}</span>
                  <button type="button" class="edit-special-btn text-slate-400 hover:text-slate-700 p-2" data-id="${st.id}" aria-label="編集"><i data-lucide="pencil" class="w-4 h-4 pointer-events-none"></i></button>
                  <button type="button" class="del-special-btn text-slate-400 hover:text-red-600 p-2" data-id="${st.id}" aria-label="削除"><i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i></button>
                </div>
              </div>`
              )
              .join('') || '<div class="py-4 text-center text-sm text-slate-500">登録されていません</div>'
          }
        </div>
        <form id="add-special-form" class="pt-3 border-t border-slate-100 space-y-2.5">
          <div class="text-xs font-bold text-slate-600">${targetYear}年の特別収支を追加</div>
          <input type="hidden" id="st-year" value="${targetYear}">
          <div class="grid grid-cols-2 gap-2.5">
            <select id="st-month" class="p-3 border border-slate-300 rounded-xl text-sm bg-slate-50">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}月</option>`).join('')}</select>
            <select id="st-type" class="p-3 border border-slate-300 rounded-xl text-sm bg-slate-50"><option value="expense">特別支出</option><option value="income">特別収入</option></select>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <input type="text" id="st-name" placeholder="項目名" class="p-3 border border-slate-300 rounded-xl text-sm bg-slate-50" required />
            <input type="number" id="st-amount" placeholder="金額" class="num p-3 border border-slate-300 rounded-xl text-sm font-bold bg-slate-50" required />
          </div>
          <input type="text" id="st-memo" placeholder="メモ（任意）" class="w-full p-3 border border-slate-300 rounded-xl text-sm bg-slate-50" />
          <button type="submit" class="w-full bg-slate-900 text-white py-3 rounded-xl text-sm font-bold">特別収支を追加</button>
        </form>
      </section>
    `;
  };

  const tabs = [
    { id: 'trend', label: '月別推移' },
    { id: 'category', label: 'カテゴリ平均' },
    { id: 'income', label: '収入・固定費' }
  ];

  return `
    <!-- Year Header & Annual Summary -->
    <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
      <div class="flex items-center justify-between">
        <button type="button" class="yearly-year-btn bg-slate-100 hover:bg-slate-200 p-2.5 rounded-xl text-slate-700" data-delta="-1" aria-label="前年">
          <i data-lucide="chevron-left" class="w-5 h-5"></i>
        </button>
        <div class="text-center">
          <h2 class="text-xl font-bold text-slate-900">${targetYear}年 分析</h2>
          <div class="text-xs text-slate-500 mt-0.5">月平均から -${formatCurrency(MONTHLY_REDUCTION_GOAL)}（年12万円削減目標）</div>
        </div>
        <button type="button" class="yearly-year-btn bg-slate-100 hover:bg-slate-200 p-2.5 rounded-xl text-slate-700" data-delta="1" aria-label="翌年">
          <i data-lucide="chevron-right" class="w-5 h-5"></i>
        </button>
      </div>

      <div class="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
        <div>
          <div class="text-xs text-slate-500">年間支出計</div>
          <div class="num text-base font-bold text-slate-900 mt-1">${formatCurrency(yearTotalOut)}</div>
        </div>
        <div class="border-x border-slate-100">
          <div class="text-xs text-slate-500">変動費 月平均</div>
          <div class="num text-base font-bold text-emerald-800 mt-1">${formatCurrency(yearAvgStats.avgMonthlyVariable)}</div>
        </div>
        <div>
          <div class="text-xs text-slate-500">残業聖域貯蓄</div>
          <div class="num text-base font-bold text-slate-900 mt-1">+${formatCurrency(yearRecordedOvertime)}</div>
        </div>
      </div>
    </section>

    <!-- 3 Spacious Segmented Sub-tabs -->
    <div class="grid grid-cols-3 gap-1.5 bg-slate-200/80 p-1.5 rounded-2xl">
      ${tabs
        .map(
          (t) => `
        <button type="button" class="yearly-subtab-btn py-2.5 px-2 rounded-xl text-sm font-bold transition-all ${
          subTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
        }" data-subtab="${t.id}">${t.label}</button>`
        )
        .join('')}
    </div>

    ${
      subTab === 'trend'
        ? renderTrendSubTab()
        : subTab === 'category'
          ? renderCategoryAvgSubTab()
          : renderIncomeAndFixedSubTab()
    }
  `;
};
