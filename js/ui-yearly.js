import {
  computeHistoricalVariableAverage,
  escapeHTML,
  formatCurrency,
  getCategoryStyle,
  getCycle
} from './cycle.js';
import { MONTHLY_REDUCTION_GOAL } from './config.js';

export const renderYearlyHTML = ({ appData, summary, yearlyState, includeFixedCostsInChart }) => {
  const { allExpenses, defense } = summary;
  const targetYear = yearlyState.year;
  const subTab = yearlyState.subTab || 'trend';

  const avgConfig = appData?.v2Settings?.averageConfig || {};
  const yearAvgStats = computeHistoricalVariableAverage(allExpenses, getCycle(new Date()), {
    manualExcludeCycles: avgConfig.excludeCycles || [],
    manualIncludeCycles: avgConfig.includeCycles || [],
    yearFilter: targetYear
  });

  const catNameById = (id) => {
    if (String(id) === 'fixed') return '固定費';
    if (String(id) === 'unassigned') return '未分類';
    const found = (appData.categories || []).find((c) => String(c.id) === String(id));
    return found ? found.name : '未分類';
  };

  const monthsData = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    key: `${targetYear}-${String(idx + 1).padStart(2, '0')}`,
    variable: 0,
    fixed: 0,
    txCount: 0,
    byCategory: {}
  }));

  allExpenses.forEach((e) => {
    if (e.is_deleted || !e.date) return;
    const c = getCycle(e.date);
    if (c.year !== targetYear) return;
    const mObj = monthsData[c.month - 1];
    if (!mObj) return;
    const amt = Number(e.amount) || 0;
    if (e.type === 'fixed') {
      mObj.fixed += amt;
    } else if (e.type !== 'income') {
      mObj.variable += amt;
      mObj.txCount += 1;
      const cid = String(e.categoryId ?? 'unassigned');
      mObj.byCategory[cid] = (mObj.byCategory[cid] || 0) + amt;
    }
  });

  const specialInYear = (appData.specialTransactions || [])
    .filter((t) => Number(t.year) === targetYear || !t.year)
    .sort((a, b) => a.month - b.month);

  const salaryInYear = (defense.salaryRecords || [])
    .filter((r) => String(r.monthKey || '').startsWith(`${targetYear}-`))
    .sort((a, b) => String(b.monthKey).localeCompare(String(a.monthKey)));

  const yearSpecialExp = specialInYear
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const yearSpecialInc = specialInYear
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);

  const validKeysSet = new Set(yearAvgStats.validCycles.map((c) => c.key));
  const excludedMap = new Map(yearAvgStats.excludedCycles.map((c) => [c.key, c]));

  const validMonthsShort =
    yearAvgStats.validCycles.length > 0
      ? `${yearAvgStats.validCycles[0].month}〜${yearAvgStats.validCycles[yearAvgStats.validCycles.length - 1].month}月（${yearAvgStats.validCycles.length}ヶ月）`
      : '対象月なし';

  // --- Sub-tab 1: Stacked Area Line Chart Matched to Category Colors ---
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
      const H = 224;
      const padL = 40;
      const padR = 16;
      const padT = 32;
      const padB = 28;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      // Aggregate category totals across plotted months
      const catTotals = {};
      plotted.forEach((m) => {
        Object.entries(m.byCategory).forEach(([cid, amt]) => {
          catTotals[cid] = (catTotals[cid] || 0) + amt;
        });
      });

      const assignedCats = Object.entries(catTotals)
        .filter(([cid, tot]) => cid !== 'unassigned' && tot > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([cid]) => {
          const name = catNameById(cid);
          const style = getCategoryStyle(cid, name, 'variable');
          return { id: cid, name, color: style.chartColor, isFixed: false, isUnassigned: false };
        });

      // Stack order (bottom -> top): Fixed (if included) -> Unassigned (neutral slate base) -> Colored categories!
      // Putting unassigned at the base avoids a washed-out "floating gap" between colored layers and the top line!
      const stackSeries = [];
      if (includeFixedCostsInChart && plotted.some((m) => m.fixed > 0)) {
        stackSeries.push({ id: 'fixed', name: '固定費', color: '#64748b', isFixed: true, isUnassigned: false });
      }
      if ((catTotals.unassigned || 0) > 0) {
        stackSeries.push({ id: 'unassigned', name: '未分類', color: '#cbd5e1', isFixed: false, isUnassigned: true });
      }
      stackSeries.push(...assignedCats);

      const vals = plotted.map((p) => p.val);
      const maxY = Math.max(20000, ...vals, avgVal) * 1.18;
      const xFor = (i) => padL + (i / (plotted.length - 1)) * plotW;
      const yFor = (v) => padT + plotH - (v / maxY) * plotH;

      // 3 clean horizontal gridlines
      const midTick = Math.round(maxY / 2 / 10000) * 10000;
      const topTick = Math.round((maxY * 0.88) / 10000) * 10000;
      const yTicks = [0, midTick, topTick];
      const gridLinesSVG = yTicks
        .map((tv) => {
          const y = yFor(tv);
          return `
            <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>
            <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#64748b">${tv === 0 ? '0' : `${Math.round(tv / 10000)}万`}</text>
          `;
        })
        .join('');

      // Clean opaque stacked area bands separated by crisp thin white hairlines (zero floating gap!)
      const cumulative = plotted.map(() => 0);
      const stackedBandsSVG = stackSeries
        .map((series) => {
          const lowerPts = plotted.map((_, i) => ({ x: xFor(i), y: yFor(cumulative[i]) }));
          const upperPts = plotted.map((m, i) => {
            const v = series.isFixed ? m.fixed : m.byCategory[series.id] || 0;
            cumulative[i] += v;
            return { x: xFor(i), y: yFor(cumulative[i]) };
          });

          const topStr = upperPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
          const bottomRevStr = lowerPts
            .slice()
            .reverse()
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' ');

          return `
            <polygon points="${topStr} ${bottomRevStr}" fill="${series.color}" fill-opacity="${series.isUnassigned ? '0.88' : '0.85'}"/>
            <polyline points="${topStr}" fill="none" stroke="#ffffff" stroke-width="0.9" stroke-linejoin="round" stroke-opacity="0.8"/>
          `;
        })
        .join('');

      // Total edge aligns 100% with the top of the final stacked band
      const totalPts = plotted.map((p, i) => ({ ...p, x: xFor(i), y: yFor(cumulative[i]) }));
      const totalLineStr = totalPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

      const refLinesSVG =
        avgVal > 0
          ? `
            <line x1="${padL}" y1="${yFor(avgVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(avgVal).toFixed(1)}" stroke="#334155" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.8"/>
            <line x1="${padL}" y1="${yFor(goalVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(goalVal).toFixed(1)}" stroke="#0b6e4f" stroke-width="1.5" stroke-dasharray="5 3" opacity="0.9"/>
          `
          : '';

      // Subtle small top markers + ALL total labels strictly ABOVE the stacked area (zero overlap!)
      const labelsSVG = totalPts
        .map((p) => {
          const shortVal = (p.val / 10000).toFixed(1);
          const labelY = Math.max(15, p.y - 10);
          return `
            <g class="jump-cycle-history-btn cursor-pointer" data-year="${targetYear}" data-month="${p.month}">
              <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="#0f172a" stroke="#ffffff" stroke-width="1.6"/>
              <text x="${p.x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a" stroke="#ffffff" stroke-width="4" paint-order="stroke">${shortVal}</text>
              <text x="${p.x.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="12" font-weight="700" fill="#475569">${p.month}月</text>
            </g>
          `;
        })
        .join('');

      const legendHTML = stackSeries
        .slice()
        .reverse()
        .map(
          (s) => `
          <span class="inline-flex items-center gap-1 text-xs text-slate-600">
            <span class="w-2.5 h-2.5 rounded-sm inline-block shrink-0" style="background:${s.color}"></span>
            <span>${escapeHTML(s.name)}</span>
          </span>`
        )
        .join('');

      lineChartSVG = `
        ${
          avgVal > 0
            ? `<div class="flex items-center justify-between text-xs pt-1 pb-2 border-b border-slate-100">
                <div class="flex items-center gap-3">
                  <span class="flex items-center gap-1.5 text-slate-600 font-bold"><span class="w-4 border-t-2 border-dashed border-slate-500 inline-block"></span>平均 ${(avgVal / 10000).toFixed(1)}万</span>
                  <span class="flex items-center gap-1.5 text-[#0b6e4f] font-bold"><span class="w-4 border-t-2 border-dashed border-[#0b6e4f] inline-block"></span>目標 ${(goalVal / 10000).toFixed(1)}万</span>
                </div>
                <span class="text-slate-400">単位: 万円</span>
              </div>`
            : ''
        }
        <div class="pt-2">
          <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible" role="img" aria-label="${targetYear}年の分野別積み上げ折れ線グラフ">
            ${gridLinesSVG}
            ${stackedBandsSVG}
            <polyline points="${totalLineStr}" fill="none" stroke="#0f172a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            ${refLinesSVG}
            ${labelsSVG}
          </svg>
        </div>
        <div class="flex flex-wrap gap-x-3 gap-y-1.5 pt-2 pb-1 border-t border-slate-100">
          ${legendHTML}
        </div>
      `;
    } else {
      lineChartSVG = `<div class="py-6 text-center text-sm text-slate-500">2ヶ月以上のデータが揃うと積み上げ折れ線グラフが表示されます</div>`;
    }

    const rowsHTML = plotted
      .slice()
      .reverse()
      .map((m) => {
        const beatGoal = !m.excluded && yearAvgStats.targetMonthlyBudget > 0 && m.variable <= yearAvgStats.targetMonthlyBudget;
        return `
          <button type="button" class="jump-cycle-history-btn w-full text-left py-2.5 border-b border-slate-100 last:border-0 hover:bg-slate-50 flex items-center justify-between gap-2" data-year="${targetYear}" data-month="${m.month}">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-sm font-bold text-slate-900">${m.month}月度</span>
              ${
                m.excluded
                  ? `<span class="text-xs text-slate-400">${escapeHTML(m.excluded.reason)}</span>`
                  : beatGoal
                    ? `<span class="text-xs font-bold text-emerald-700">-1万円達成</span>`
                    : ''
              }
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <span class="num text-sm font-bold text-slate-900">${formatCurrency(m.val)}</span>
              <i data-lucide="chevron-right" class="w-4 h-4 text-slate-400"></i>
            </div>
          </button>`;
      })
      .join('');

    return `
      <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-slate-900">月別支出の積み上げ推移</h3>
          <label class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
            <input type="checkbox" id="toggle-fixed-chart" class="w-4 h-4 rounded text-[#0b6e4f]" ${includeFixedCostsInChart ? 'checked' : ''}>
            <span>固定費込</span>
          </label>
        </div>
        ${lineChartSVG}
        <div class="pt-1 border-t border-slate-100">${rowsHTML}</div>
      </section>
    `;
  };

  // --- Sub-tab 2: Compact Above-the-Fold Category Averages Matched to Category Colors ---
  const renderCategoryAvgSubTab = () => {
    const validCount = yearAvgStats.completedMonthsCount;
    const catList = [
      ...appData.categories.filter((c) => c.type === 'variable').map((c) => ({ id: String(c.id), name: c.name })),
      { id: 'unassigned', name: '未分類' }
    ]
      .map((c) => ({ ...c, avg: yearAvgStats.categoryAvgMap[c.id] || 0 }))
      .filter((c) => c.avg > 0)
      .sort((a, b) => b.avg - a.avg);

    const maxAvg = Math.max(1, ...catList.map((c) => c.avg));

    const allRecordedCycles = [...yearAvgStats.validCycles, ...yearAvgStats.excludedCycles]
      .filter((c) => !c.isInProgress)
      .sort((a, b) => a.key.localeCompare(b.key));

    const toggleCyclesHTML = allRecordedCycles
      .map((c) => {
        const isIncluded = validKeysSet.has(c.key);
        return `
          <div class="py-2 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2">
            <span class="text-sm font-bold text-slate-800">${c.month}月度 <span class="num font-normal text-xs text-slate-500 ml-1">${formatCurrency(c.total)}（${c.txCount}件）</span></span>
            <button type="button" class="toggle-avg-cycle-btn text-xs font-bold px-2.5 py-1 rounded-lg border ${
              isIncluded ? 'bg-[#0b6e4f] text-white border-[#0b6e4f]' : 'bg-white text-slate-600 border-slate-300'
            }" data-cycle-key="${escapeHTML(c.key)}" data-included="${isIncluded ? '1' : '0'}">
              ${isIncluded ? '集計中' : '除外中'}
            </button>
          </div>`;
      })
      .join('');

    return `
      <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
        <details class="pb-2.5 border-b border-slate-100">
          <summary class="flex items-center justify-between gap-2 cursor-pointer">
            <span class="text-xs font-bold text-slate-600">対象：${escapeHTML(validMonthsShort)}（不完全月除外）</span>
            <span class="text-xs font-bold text-emerald-800 flex items-center gap-0.5 shrink-0">月を調整 <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i></span>
          </summary>
          <div class="mt-2 pt-2 border-t border-slate-100">
            ${toggleCyclesHTML || '<div class="text-xs text-slate-500 py-1">調整できる完了月がありません</div>'}
          </div>
        </details>

        <div class="space-y-2.5">
          ${
            catList.length
              ? catList
                  .map((c) => {
                    const barW = Math.max(4, Math.round((c.avg / maxAvg) * 100));
                    const style = getCategoryStyle(c.id, c.name, 'variable');
                    return `
                    <div class="space-y-1">
                      <div class="flex items-center justify-between gap-2">
                        <span class="flex items-center gap-2 text-sm font-bold text-slate-900 truncate">
                          ${
                            style.isUnassigned
                              ? `<span class="w-2.5 h-2.5 rounded-full border border-slate-300 inline-block shrink-0"></span>`
                              : `<span class="w-2.5 h-2.5 rounded-full inline-block shrink-0" style="background:${style.chartColor}"></span>`
                          }
                          <span class="truncate">${escapeHTML(c.name)}</span>
                        </span>
                        <span class="num text-sm font-bold text-slate-900 shrink-0">${formatCurrency(c.avg)}<span class="text-xs font-normal text-slate-400"> /月</span></span>
                      </div>
                      <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div class="h-full rounded-full" style="width: ${barW}%; background: ${style.chartColor}"></div>
                      </div>
                    </div>`;
                  })
                  .join('')
              : `<div class="py-6 text-center text-sm text-slate-500">有効な完了月データがありません（${validCount}ヶ月）</div>`
          }
        </div>
      </section>
    `;
  };

  // --- Sub-tab 3: Base Salary Defense, Salary Records, Fixed & Special ---
  const renderIncomeAndFixedSubTab = () => {
    const fixedTotalMonth = (appData.fixedCosts || []).reduce((s, fc) => s + (Number(fc.amount) || 0), 0);

    return `
      <!-- 1-Month Advance Buffer -->
      <section class="bg-slate-900 text-white rounded-2xl p-4 shadow-sm space-y-2.5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold">残業代貯蓄（1ヶ月前払いクッション）</h3>
          <span class="num text-sm font-bold text-emerald-300">${defense.bufferProgressPct}%</span>
        </div>
        <div class="w-full h-2 bg-white/15 rounded-full overflow-hidden">
          <div class="h-full bg-emerald-400 rounded-full" style="width: ${defense.bufferProgressPct}%"></div>
        </div>
        <div class="flex justify-between text-xs text-slate-300 num">
          <span>累計: ${formatCurrency(defense.totalOvertimeSaved)}</span>
          <span>目標: ${formatCurrency(defense.overtimeBufferTarget)}</span>
        </div>
      </section>

      <!-- Base Salary Defense Config -->
      <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
        <h3 class="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">基本給オンリー防衛ライン</h3>
        <form id="income-profile-form" class="space-y-2.5">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">残業ゼロ時の基本給手取り（月額）</label>
            <input type="number" id="prof-base-salary" value="${defense.baseSalaryNet}" class="num w-full p-2.5 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" required />
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">先取り貯蓄（月額）</label>
              <input type="number" id="prof-preemptive-savings" value="${defense.preemptiveSavings}" class="num w-full p-2.5 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" required />
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">前払い目標額</label>
              <input type="number" id="prof-buffer-target" value="${defense.overtimeBufferTarget}" class="num w-full p-2.5 border border-slate-300 rounded-xl text-base font-bold bg-slate-50" required />
            </div>
          </div>
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
            残業ゼロ変動費上限：<strong class="num text-sm">${formatCurrency(defense.baseSalaryLivingCap)} / 月</strong>
          </div>
          <button type="submit" class="w-full bg-slate-900 text-white py-3 rounded-xl text-sm font-bold">防衛ラインを保存</button>
        </form>
      </section>

      <!-- Monthly Salary Records -->
      <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
        <div class="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 class="text-sm font-bold text-slate-900">${targetYear}年 給料実績</h3>
          <button type="button" id="open-salary-modal-btn" class="bg-[#0b6e4f] text-white text-xs font-bold px-3 py-1.5 rounded-lg">給料を追加</button>
        </div>
        <div class="divide-y divide-slate-100">
          ${
            salaryInYear.length
              ? salaryInYear
                  .map(
                    (r) => `
                <div class="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div class="text-sm font-bold text-slate-900">${escapeHTML(r.monthKey)}</div>
                    <div class="text-xs text-slate-600 num">基本給 ${formatCurrency(r.baseNet)} / 残業代貯蓄 +${formatCurrency((r.overtimeNet || 0) + (r.bonusNet || 0))}</div>
                  </div>
                  <button type="button" class="del-salary-record-btn text-slate-400 hover:text-red-600 p-1.5" data-id="${escapeHTML(r.id)}" aria-label="削除">
                    <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
                  </button>
                </div>`
                  )
                  .join('')
              : `<div class="py-3 text-center text-sm text-slate-500">記録がありません</div>`
          }
        </div>
      </section>

      <!-- Fixed Costs Inline -->
      <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
        <div class="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 class="text-sm font-bold text-slate-900">毎月の固定費</h3>
          <span class="num text-sm font-bold text-slate-800">月 ${formatCurrency(fixedTotalMonth)}</span>
        </div>
        <div class="divide-y divide-slate-100">
          ${(appData.fixedCosts || [])
            .map(
              (fc) => `
            <div class="py-2.5 flex justify-between items-center gap-2">
              <div>
                <div class="text-sm font-bold text-slate-900">${escapeHTML(fc.name)}</div>
                <div class="text-xs text-slate-500">${fc.withdrawalDay === 99 ? '月末' : fc.withdrawalDay + '日'}引落</div>
              </div>
              <div class="flex items-center gap-2">
                <span class="num text-sm font-bold text-slate-900">${formatCurrency(fc.amount)}</span>
                <button type="button" class="del-fixed-btn text-slate-400 hover:text-red-600 p-1.5" data-id="${fc.id}" aria-label="削除">
                  <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
            </div>`
            )
            .join('') || '<div class="py-3 text-center text-sm text-slate-500">固定費なし</div>'}
        </div>
        <form id="add-fixed-form" class="pt-2.5 border-t border-slate-100 space-y-2">
          <input type="text" id="new-fixed-name" placeholder="固定費名を追加" class="w-full p-2.5 border border-slate-300 rounded-xl text-sm bg-slate-50" required />
          <div class="grid grid-cols-2 gap-2">
            <input type="number" id="new-fixed-amount" placeholder="月額" class="num p-2.5 border border-slate-300 rounded-xl text-sm font-bold bg-slate-50" required />
            <select id="new-fixed-day" class="p-2.5 border border-slate-300 rounded-xl text-sm bg-slate-50" required>
              <option value="25">25日引落</option>
              ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}日引落</option>`).join('')}
              <option value="99">月末引落</option>
            </select>
          </div>
          <button type="submit" class="w-full bg-slate-900 text-white py-2.5 rounded-xl text-sm font-bold">固定費を追加</button>
        </form>
      </section>

      <!-- Special Transactions Inline -->
      <section class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
        <div class="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 class="text-sm font-bold text-slate-900">${targetYear}年 特別収支</h3>
          <span class="num text-sm font-bold text-slate-700">差引 ${formatCurrency(yearSpecialInc - yearSpecialExp)}</span>
        </div>
        <div class="divide-y divide-slate-100">
          ${
            specialInYear
              .map(
                (st) => `
              <div class="py-2.5 flex justify-between items-center gap-2">
                <div class="min-w-0">
                  <div class="text-sm font-bold text-slate-900 truncate">${st.month}月  ${escapeHTML(st.name)}</div>
                  ${st.memo ? `<div class="text-xs text-slate-500 truncate">${escapeHTML(st.memo)}</div>` : ''}
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <span class="num text-sm font-bold ${st.type === 'income' ? 'text-blue-700' : 'text-red-700'} mr-1">${st.type === 'income' ? '+' : '-'}${formatCurrency(st.amount)}</span>
                  <button type="button" class="edit-special-btn text-slate-400 hover:text-slate-700 p-1.5" data-id="${st.id}" aria-label="編集"><i data-lucide="pencil" class="w-4 h-4 pointer-events-none"></i></button>
                  <button type="button" class="del-special-btn text-slate-400 hover:text-red-600 p-1.5" data-id="${st.id}" aria-label="削除"><i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i></button>
                </div>
              </div>`
              )
              .join('') || '<div class="py-3 text-center text-sm text-slate-500">登録されていません</div>'
          }
        </div>
        <form id="add-special-form" class="pt-2.5 border-t border-slate-100 space-y-2">
          <input type="hidden" id="st-year" value="${targetYear}">
          <div class="grid grid-cols-2 gap-2">
            <select id="st-month" class="p-2.5 border border-slate-300 rounded-xl text-sm bg-slate-50">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}月</option>`).join('')}</select>
            <select id="st-type" class="p-2.5 border border-slate-300 rounded-xl text-sm bg-slate-50"><option value="expense">特別支出</option><option value="income">特別収入</option></select>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <input type="text" id="st-name" placeholder="項目名" class="p-2.5 border border-slate-300 rounded-xl text-sm bg-slate-50" required />
            <input type="number" id="st-amount" placeholder="金額" class="num p-2.5 border border-slate-300 rounded-xl text-sm font-bold bg-slate-50" required />
          </div>
          <input type="text" id="st-memo" placeholder="メモ（任意）" class="w-full p-2.5 border border-slate-300 rounded-xl text-sm bg-slate-50" />
          <button type="submit" class="w-full bg-slate-900 text-white py-2.5 rounded-xl text-sm font-bold">特別収支を追加</button>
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
    <!-- Slim 1-Row Year & Monthly Average Strip -->
    <section class="bg-white rounded-2xl px-3.5 py-2.5 border border-slate-200 shadow-sm flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <button type="button" class="yearly-year-btn bg-slate-100 hover:bg-slate-200 p-1.5 rounded-lg text-slate-700" data-delta="-1" aria-label="前年">
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
        </button>
        <span class="text-base font-bold text-slate-900 px-1">${targetYear}年</span>
        <button type="button" class="yearly-year-btn bg-slate-100 hover:bg-slate-200 p-1.5 rounded-lg text-slate-700" data-delta="1" aria-label="翌年">
          <i data-lucide="chevron-right" class="w-4 h-4"></i>
        </button>
      </div>
      <div class="text-right">
        <div class="text-xs text-slate-500">変動費 月平均 / -1万目標</div>
        <div class="num text-sm font-bold text-slate-900">
          ${formatCurrency(yearAvgStats.avgMonthlyVariable)} <span class="text-emerald-700">/ ${formatCurrency(yearAvgStats.targetMonthlyBudget)}</span>
        </div>
      </div>
    </section>

    <!-- 3 Clean Sub-tabs -->
    <div class="grid grid-cols-3 gap-1 bg-slate-200/80 p-1 rounded-xl">
      ${tabs
        .map(
          (t) => `
        <button type="button" class="yearly-subtab-btn py-2 px-1 rounded-lg text-sm font-bold transition-all ${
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
