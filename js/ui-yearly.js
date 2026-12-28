import {
  computeHistoricalVariableAverage,
  escapeHTML,
  formatCurrency,
  getCategoryStyle,
  getCycle
} from './cycle.js';
import { computeFurusatoLimit2026 } from './payslip.js';
import { MONTHLY_REDUCTION_GOAL } from './config.js';

const renderInfoBtn = (topic, label) => `
  <button type="button" class="info-help-btn inline-flex items-center justify-center w-5 h-5 rounded-full text-[#9CA3AF] hover:text-[#0A6C3B] hover:bg-[#EFF7F2] transition-colors align-middle ml-1" data-topic="${topic}" aria-label="${escapeHTML(label)}の説明">
    <i data-lucide="info" class="w-3.5 h-3.5 pointer-events-none"></i>
  </button>`;

export const renderYearlyHTML = ({
  appData,
  summary,
  yearlyState,
  includeFixedCostsInChart,
  bonusUiState = { isRecording: false, isLoading: false }
}) => {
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

  // --- Sub-tab 1: Stacked Area Line Chart ---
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

      const midTick = Math.round(maxY / 2 / 10000) * 10000;
      const topTick = Math.round((maxY * 0.88) / 10000) * 10000;
      const yTicks = [0, midTick, topTick];
      const gridLinesSVG = yTicks
        .map((tv) => {
          const y = yFor(tv);
          return `
            <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#F1F3F5" stroke-width="1"/>
            <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#9CA3AF">${tv === 0 ? '0' : `${Math.round(tv / 10000)}万`}</text>
          `;
        })
        .join('');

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

      const totalPts = plotted.map((p, i) => ({ ...p, x: xFor(i), y: yFor(cumulative[i]) }));
      const totalLineStr = totalPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

      const refLinesSVG =
        avgVal > 0
          ? `
            <line x1="${padL}" y1="${yFor(avgVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(avgVal).toFixed(1)}" stroke="#4B5563" stroke-width="1.3" stroke-dasharray="4 3" opacity="0.75"/>
            <line x1="${padL}" y1="${yFor(goalVal).toFixed(1)}" x2="${W - padR}" y2="${yFor(goalVal).toFixed(1)}" stroke="#0A6C3B" stroke-width="1.5" stroke-dasharray="5 3" opacity="0.9"/>
          `
          : '';

      const labelsSVG = totalPts
        .map((p) => {
          const shortVal = (p.val / 10000).toFixed(1);
          const labelY = Math.max(15, p.y - 10);
          return `
            <g class="jump-cycle-history-btn cursor-pointer" data-year="${targetYear}" data-month="${p.month}">
              <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="#111827" stroke="#ffffff" stroke-width="1.6"/>
              <text x="${p.x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#111827" stroke="#ffffff" stroke-width="4" paint-order="stroke">${shortVal}</text>
              <text x="${p.x.toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="12" font-weight="600" fill="#6B7280">${p.month}月</text>
            </g>
          `;
        })
        .join('');

      const legendHTML = stackSeries
        .slice()
        .reverse()
        .map(
          (s) => `
          <span class="inline-flex items-center gap-1.5 text-xs text-[#6B7280]">
            <span class="w-2 h-2 rounded-full inline-block shrink-0" style="background:${s.color}"></span>
            <span>${escapeHTML(s.name)}</span>
          </span>`
        )
        .join('');

      lineChartSVG = `
        ${
          avgVal > 0
            ? `<div class="flex items-center justify-between text-xs pt-1 pb-2.5 border-b border-[#F1F3F5]">
                <div class="flex items-center gap-3.5">
                  <span class="flex items-center gap-1.5 text-[#6B7280] font-medium"><span class="w-4 border-t-2 border-dashed border-[#6B7280] inline-block"></span>平均 ${(avgVal / 10000).toFixed(1)}万</span>
                  <span class="flex items-center gap-1.5 text-[#0A6C3B] font-semibold"><span class="w-4 border-t-2 border-dashed border-[#0A6C3B] inline-block"></span>目標 ${(goalVal / 10000).toFixed(1)}万</span>
                </div>
                <span class="text-[#9CA3AF]">単位: 万円</span>
              </div>`
            : ''
        }
        <div class="pt-2">
          <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto overflow-visible" role="img" aria-label="${targetYear}年の分野別積み上げ折れ線グラフ">
            ${gridLinesSVG}
            ${stackedBandsSVG}
            <polyline points="${totalLineStr}" fill="none" stroke="#111827" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
            ${refLinesSVG}
            ${labelsSVG}
          </svg>
        </div>
        <div class="flex flex-wrap gap-x-3.5 gap-y-1.5 pt-3 pb-1 border-t border-[#F1F3F5]">
          ${legendHTML}
        </div>
      `;
    } else {
      lineChartSVG = `<div class="py-8 text-center text-sm text-[#6B7280]">2ヶ月以上のデータが揃うと積み上げ折れ線グラフが表示されます</div>`;
    }

    const rowsHTML = plotted
      .slice()
      .reverse()
      .map((m) => {
        const beatGoal = !m.excluded && yearAvgStats.targetMonthlyBudget > 0 && m.variable <= yearAvgStats.targetMonthlyBudget;
        return `
          <button type="button" class="jump-cycle-history-btn w-full text-left py-3 border-b border-[#F1F3F5] last:border-0 hover:bg-[#F7F8FA] flex items-center justify-between gap-2 transition-colors" data-year="${targetYear}" data-month="${m.month}">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="text-sm font-semibold text-[#111827]">${m.month}月度</span>
              ${
                m.excluded
                  ? `<span class="text-xs text-[#9CA3AF]">${escapeHTML(m.excluded.reason)}</span>`
                  : beatGoal
                    ? `<span class="text-xs font-semibold text-[#0A6C3B]">-1万円達成</span>`
                    : ''
              }
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <span class="num text-[15px] font-semibold text-[#111827]">${formatCurrency(m.val)}</span>
              <i data-lucide="chevron-right" class="w-4 h-4 text-[#9CA3AF]"></i>
            </div>
          </button>`;
      })
      .join('');

    return `
      <section class="card-surface p-5 space-y-2.5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-[#111827]">月別支出の積み上げ推移</h3>
          <label class="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] cursor-pointer">
            <input type="checkbox" id="toggle-fixed-chart" class="w-4 h-4 rounded text-[#0A6C3B]" ${includeFixedCostsInChart ? 'checked' : ''}>
            <span>固定費込</span>
          </label>
        </div>
        ${lineChartSVG}
        <div class="pt-2 border-t border-[#F1F3F5]">${rowsHTML}</div>
      </section>
    `;
  };

  // --- Sub-tab 2: Category Averages ---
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
          <div class="py-2.5 border-b border-[#F1F3F5] last:border-0 flex items-center justify-between gap-2">
            <span class="text-sm font-semibold text-[#111827]">${c.month}月度 <span class="num font-normal text-xs text-[#6B7280] ml-1">${formatCurrency(c.total)}（${c.txCount}件）</span></span>
            <button type="button" class="toggle-avg-cycle-btn text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
              isIncluded ? 'bg-[#0A6C3B] text-white' : 'bg-[#F7F8FA] text-[#6B7280]'
            }" data-cycle-key="${escapeHTML(c.key)}" data-included="${isIncluded ? '1' : '0'}">
              ${isIncluded ? '集計中' : '除外中'}
            </button>
          </div>`;
      })
      .join('');

    return `
      <section class="card-surface p-5 space-y-4">
        <details class="pb-3 border-b border-[#F1F3F5]">
          <summary class="flex items-center justify-between gap-2 cursor-pointer">
            <span class="text-xs font-medium text-[#6B7280]">対象：${escapeHTML(validMonthsShort)}（不完全月除外）</span>
            <span class="text-xs font-semibold text-[#0A6C3B] inline-flex items-center gap-0.5 shrink-0">月を調整 <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i></span>
          </summary>
          <div class="mt-3 pt-2 border-t border-[#F1F3F5]">
            ${toggleCyclesHTML || '<div class="text-xs text-[#6B7280] py-1">調整できる完了月がありません</div>'}
          </div>
        </details>

        <div class="space-y-3.5">
          ${
            catList.length
              ? catList
                  .map((c) => {
                    const barW = Math.max(4, Math.round((c.avg / maxAvg) * 100));
                    const style = getCategoryStyle(c.id, c.name, 'variable');
                    return `
                    <div class="space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <span class="flex items-center gap-2 text-sm font-semibold text-[#111827] truncate">
                          ${
                            style.isUnassigned
                              ? `<span class="w-2.5 h-2.5 rounded-full border border-[#D1D5DB] inline-block shrink-0"></span>`
                              : `<span class="w-2.5 h-2.5 rounded-full inline-block shrink-0" style="background:${style.chartColor}"></span>`
                          }
                          <span class="truncate">${escapeHTML(c.name)}</span>
                        </span>
                        <span class="num text-[15px] font-semibold text-[#111827] shrink-0">${formatCurrency(c.avg)}<span class="text-xs font-normal text-[#9CA3AF]"> /月</span></span>
                      </div>
                      <div class="w-full h-1.5 bg-[#F1F3F5] rounded-full overflow-hidden">
                        <div class="h-full rounded-full" style="width: ${barW}%; background: ${style.chartColor}"></div>
                      </div>
                    </div>`;
                  })
                  .join('')
              : `<div class="py-8 text-center text-sm text-[#6B7280]">有効な完了月データがありません（${validCount}ヶ月）</div>`
          }
        </div>
      </section>
    `;
  };

  // --- Sub-tab 3: Payslip PDF Import, Furusato Nozei Calculator, Base Salary Defense & Fixed Costs ---
  const renderIncomeAndFixedSubTab = () => {
    const fixedTotalMonth = (appData.fixedCosts || []).reduce((s, fc) => s + (Number(fc.amount) || 0), 0);
    const furusatoCfg = appData?.v2Settings?.furusatoConfig || {};
    const furusato = computeFurusatoLimit2026({
      salaryRecords: defense.salaryRecords || [],
      targetYear,
      furusatoConfig: furusatoCfg,
      fixedCosts: appData.fixedCosts || [],
      allExpenses,
      specialTransactions: appData.specialTransactions || []
    });
    const autoDed = furusato.autoDed || { detectedItems: [], lifeInsIncomeTax: 0, lifeInsResidentTax: 0, idecoDeduction: 0 };

    return `
      <!-- Payslip PDF Quick Import Banner (Single or Full-Year Multi-PDF!) -->
      <section class="card-surface p-5 space-y-3" aria-label="給与明細PDF読込">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-[#111827]">給与明細PDFを自動読込</h3>
            <p class="text-xs text-[#6B7280] mt-0.5">1ヶ月分でも1年分まとめてでもOK（端末内処理）</p>
          </div>
          <button type="button" id="trigger-payslip-pdf-btn" class="shrink-0 bg-[#0A6C3B] hover:bg-[#07532D] text-white text-xs font-semibold px-4 py-2.5 rounded-xl inline-flex items-center gap-1.5 transition-colors">
            <i data-lucide="file-up" class="w-4 h-4"></i>
            <span>PDF読込</span>
          </button>
          <input type="file" id="payslip-pdf-input" accept="application/pdf,.pdf" multiple class="hidden">
        </div>
      </section>

      <!-- Furusato Nozei 2026 Limit Card (Single Salaried Employee) -->
      <section class="card-surface p-5 space-y-3.5" aria-label="ふるさと納税上限額">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-bold text-[#111827] inline-flex items-center">
            <span>${targetYear}年 ふるさと納税 上限目安</span>
            ${renderInfoBtn('furusato', 'ふるさと納税上限額')}
          </h3>
          <span class="text-xs font-medium text-[#6B7280]">独身・会社員</span>
        </div>

        ${
          furusato.hasPayslipData
            ? `<div class="flex items-end justify-between gap-3">
                <div>
                  <div class="text-xs text-[#6B7280]">おすすめ安全上限（自己負担2,000円）</div>
                  <div class="num text-3xl font-bold text-[#0A6C3B] mt-0.5">${formatCurrency(furusato.safeLimit)}</div>
                  <div class="text-xs text-[#6B7280] mt-1 num">理論上限 ${formatCurrency(furusato.theoreticalMax)}（${escapeHTML(furusato.basisLabel)}）</div>
                </div>
                ${
                  furusato.donatedThisYear > 0
                    ? `<div class="text-right shrink-0">
                        <div class="text-xs text-[#6B7280]">残り寄付枠</div>
                        <div class="num text-lg font-bold text-[#111827]">${formatCurrency(furusato.remainingSafeLimit)}</div>
                      </div>`
                    : ''
                }
              </div>

              <div class="grid grid-cols-3 gap-2 pt-3 border-t border-[#F1F3F5] text-left">
                <div>
                  <div class="text-xs text-[#6B7280]">${furusato.isProjected ? '推定課税年収' : '年間課税年収'}</div>
                  <div class="num text-sm font-semibold text-[#111827] mt-0.5">${formatCurrency(furusato.annualTaxableSalary)}</div>
                </div>
                <div>
                  <div class="text-xs text-[#6B7280]">${furusato.isProjected ? '推定社保計' : furusato.socialInsEstimated ? '推計社保計' : '年間社保計'}</div>
                  <div class="num text-sm font-semibold text-[#111827] mt-0.5">${formatCurrency(furusato.annualSocialInsurance)}</div>
                </div>
                <div>
                  <div class="text-xs text-[#6B7280]">所得税率</div>
                  <div class="num text-sm font-semibold text-[#111827] mt-0.5">${furusato.incomeTaxRatePct}%</div>
                </div>
              </div>

              ${
                autoDed.detectedItems.length > 0
                  ? `<div class="bg-[#F7F8FA] rounded-2xl p-3.5 space-y-1.5">
                      <div class="text-xs font-semibold text-[#0A6C3B]">家計簿から自動抽出した控除（反映済）</div>
                      ${autoDed.detectedItems
                        .map(
                          (item) => `
                        <div class="flex items-center justify-between gap-2 text-xs text-[#374151]">
                          <span class="truncate">${escapeHTML(item.name)}（${escapeHTML(item.detail)}）</span>
                          <span class="num font-semibold shrink-0">${formatCurrency(item.annualPaid)}/年</span>
                        </div>`
                        )
                        .join('')}
                      ${
                        autoDed.lifeInsIncomeTax > 0
                          ? `<div class="pt-1 border-t border-[#E5E7EB] text-xs text-[#6B7280] num">
                              生命保険料控除：所得税 -${formatCurrency(autoDed.lifeInsIncomeTax)} ／ 住民税 -${formatCurrency(autoDed.lifeInsResidentTax)}
                              <span class="block mt-0.5 text-[#9CA3AF]">※ 住民税控除は年56,000円超で上限（28,000円）のため、6ヶ月超の加入なら上限額は同じです</span>
                            </div>`
                          : ''
                      }
                    </div>`
                  : ''
              }

              ${
                furusato.hasDcInPayslip
                  ? `<p class="text-xs text-[#6B7280] leading-relaxed">※ 賞与明細を一緒に読み込んで問題ありません（年間課税年収・社保に自動合算）。選択制DC掛金も反映済です。</p>`
                  : ''
              }

              <details class="pt-2 border-t border-[#F1F3F5]">
                <summary class="flex items-center justify-between cursor-pointer text-xs font-semibold text-[#4B5563]">
                  <span>賞与見込み・寄付済額を調整する</span>
                  <i data-lucide="chevron-down" class="w-4 h-4 text-[#9CA3AF]"></i>
                </summary>
                <form id="furusato-config-form" class="mt-3 space-y-2.5">
                  <div class="grid grid-cols-2 gap-2.5">
                    <div>
                      <label class="block text-xs text-[#6B7280] mb-1">年間賞与見込（未読込分）</label>
                      <input type="number" id="furu-bonus" value="${Number(furusatoCfg.estimatedAnnualBonus) || 0}" class="num w-full p-2.5 rounded-xl text-sm font-semibold bg-[#F7F8FA]" min="0">
                    </div>
                    <div>
                      <label class="block text-xs text-[#6B7280] mb-1">今年すでに寄付した額</label>
                      <input type="number" id="furu-donated" value="${Number(furusatoCfg.donatedThisYear) || 0}" class="num w-full p-2.5 rounded-xl text-sm font-semibold bg-[#F7F8FA]" min="0">
                    </div>
                  </div>
                  <div>
                    <label class="block text-xs text-[#6B7280] mb-1">生命保険料などその他控除（任意）</label>
                    <input type="number" id="furu-other-ded" value="${Number(furusatoCfg.otherDeductions) || 0}" class="num w-full p-2.5 rounded-xl text-sm font-semibold bg-[#F7F8FA]" min="0">
                  </div>
                  <button type="submit" class="w-full bg-[#111827] text-white py-2.5 rounded-xl text-xs font-semibold">条件を反映して再計算</button>
                </form>
              </details>`
            : `<div class="py-3 text-sm text-[#6B7280] leading-relaxed">
                上の「PDF読込」から給与明細PDFを読み込むと、${targetYear}年のふるさと納税上限額（令和8年税制・独身基準）を自動算出します。
              </div>`
        }
      </section>

      <!-- Bonus Allocation Planner & Budget vs Actual History -->
      ${(() => {
        const storedPlans = Array.isArray(appData?.v2Settings?.bonusPlans)
          ? appData.v2Settings.bonusPlans
          : appData?.v2Settings?.bonusPlan
            ? [{ id: 'default_bonus', label: `${targetYear}年 賞与`, ...appData.v2Settings.bonusPlan }]
            : [];
        const activePlanId = bonusUiState?.activePlanId || storedPlans[0]?.id || null;
        const bPlan = storedPlans.find((p) => String(p.id) === String(activePlanId)) || storedPlans[0] || null;
        const chartView = bonusUiState?.chartView === 'actual' ? 'actual' : 'budget';

        const latestBonusRec = (defense.salaryRecords || [])
          .filter((r) => r.isBonus && Number(r.bonusNet || r.netPay) > 0)
          .sort((a, b) => String(b.monthKey).localeCompare(String(a.monthKey)))[0];
        const defaultBonusAmt = bPlan?.totalAmount || Number(latestBonusRec?.bonusNet || latestBonusRec?.netPay) || 200000;
        const items = Array.isArray(bPlan?.items) ? bPlan.items : [];
        const getItemActual = (it) => {
          const usages = Array.isArray(it.usages) ? it.usages : [];
          if (usages.length > 0) return usages.reduce((s, u) => s + (Number(u.amount) || 0), 0);
          return it.done ? Number(it.amount) || 0 : 0;
        };
        const allocatedSum = items.reduce((s, it) => s + (Number(it.amount) || 0), 0);
        const actualSum = items.reduce((s, it) => s + getItemActual(it), 0);
        const bonusTotal = Number(bPlan?.totalAmount) || allocatedSum || 0;
        const unallocated = bonusTotal - allocatedSum;
        const remainingToSpend = bonusTotal - actualSum;
        const execPct = bonusTotal > 0 ? Math.min(100, Math.round((actualSum / bonusTotal) * 100)) : 0;

        const pieColors = ['#0A6C3B', '#2563EB', '#D97706', '#7C3AED', '#E11D48', '#0891B2', '#4F46E5'];

        // Build clean SVG Donut Chart (% based, toggleable between 予算 vs 実績!)
        let donutChartHTML = '';
        if (items.length > 0 && (allocatedSum > 0 || actualSum > 0)) {
          const R = 42;
          const C = 2 * Math.PI * R;
          const denom = chartView === 'actual' ? actualSum : allocatedSum;
          let accPct = 0;
          const segmentsSVG = denom > 0
            ? items
                .map((it, idx) => {
                  const val = chartView === 'actual' ? getItemActual(it) : Number(it.amount) || 0;
                  if (val <= 0) return '';
                  const frac = val / denom;
                  const dashLen = frac * C;
                  const offset = -accPct * C;
                  accPct += frac;
                  const col = pieColors[idx % pieColors.length];
                  return `<circle cx="56" cy="56" r="${R}" fill="none" stroke="${col}" stroke-width="15" stroke-dasharray="${dashLen.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 56 56)"/>`;
                })
                .join('')
            : '';

          const legendHTML = items
            .map((it, idx) => {
              const budgetVal = Number(it.amount) || 0;
              const actualVal = getItemActual(it);
              const val = chartView === 'actual' ? actualVal : budgetVal;
              const pct = denom > 0 ? Math.round((val / denom) * 100) : 0;
              const col = pieColors[idx % pieColors.length];
              return `
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="flex items-center gap-1.5 min-w-0">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${col}"></span>
                    <span class="text-[#374151] font-medium truncate">${escapeHTML(it.name)}</span>
                  </span>
                  <span class="num font-bold text-[#111827] shrink-0">${pct}%</span>
                </div>`;
            })
            .join('');

          donutChartHTML = `
            <div class="space-y-3 pt-1">
              <div class="flex items-center justify-between gap-2">
                <div class="inline-flex bg-[#F7F8FA] p-1 rounded-xl">
                  <button type="button" class="bonus-chart-view-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${chartView === 'budget' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'}" data-view="budget">予算の割合</button>
                  <button type="button" class="bonus-chart-view-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${chartView === 'actual' ? 'bg-white text-[#0A6C3B] shadow-xs' : 'text-[#6B7280]'}" data-view="actual">実績の割合</button>
                </div>
                <span class="num text-xs font-semibold ${remainingToSpend < 0 ? 'text-red-600' : 'text-[#6B7280]'}">
                  ${remainingToSpend >= 0 ? `未消化 ${formatCurrency(remainingToSpend)}` : `${formatCurrency(Math.abs(remainingToSpend))} 超過`}
                </span>
              </div>

              <div class="flex items-center gap-4">
                <div class="relative w-28 h-28 shrink-0">
                  <svg viewBox="0 0 112 112" class="w-28 h-28" role="img" aria-label="ボーナス予算・実績の円グラフ">
                    <circle cx="56" cy="56" r="${R}" fill="none" stroke="#F1F3F5" stroke-width="15"/>
                    ${segmentsSVG}
                  </svg>
                  <div class="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <span class="text-xs text-[#6B7280] leading-none">${chartView === 'actual' ? '実績消化' : '実行率'}</span>
                    <span class="num text-base font-bold text-[#111827] mt-0.5 leading-none">${execPct}%</span>
                    <span class="num text-xs text-[#6B7280] mt-0.5 leading-none">${chartView === 'actual' && actualSum === 0 ? '未記録' : `${Math.round(actualSum / 10000)}万`}</span>
                  </div>
                </div>
                <div class="flex-1 min-w-0 space-y-1.5">
                  ${legendHTML}
                </div>
              </div>

              <div class="grid grid-cols-3 gap-2 bg-[#F7F8FA] rounded-2xl p-3 text-center">
                <div>
                  <div class="text-xs text-[#6B7280]">ボーナス額</div>
                  <div class="num text-xs font-bold text-[#111827] mt-0.5">${formatCurrency(bonusTotal)}</div>
                </div>
                <div>
                  <div class="text-xs text-[#6B7280]">使った実績</div>
                  <div class="num text-xs font-bold text-[#0A6C3B] mt-0.5">${formatCurrency(actualSum)}</div>
                </div>
                <div>
                  <div class="text-xs text-[#6B7280]">残り枠</div>
                  <div class="num text-xs font-bold ${remainingToSpend < 0 ? 'text-red-600' : 'text-[#111827]'} mt-0.5">${formatCurrency(remainingToSpend)}</div>
                </div>
              </div>
            </div>`;
        }

        const isBonusRec = Boolean(bonusUiState?.isRecording);
        const isBonusLoading = Boolean(bonusUiState?.isLoading);

        // Selector pills for multiple bonuses (summer, winter, past years...)
        const planTabsHTML = `
          <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
            ${storedPlans
              .map((p) => {
                const isAct = bPlan && String(p.id) === String(bPlan.id);
                return `<button type="button" class="select-bonus-plan-btn shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  isAct ? 'bg-[#111827] text-white' : 'bg-[#F7F8FA] text-[#4B5563] hover:bg-[#ECEFF3]'
                }" data-id="${escapeHTML(p.id)}">${escapeHTML(p.label || '賞与')}</button>`;
              })
              .join('')}
            <button type="button" id="new-bonus-plan-btn" class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#EFF7F2] hover:bg-[#E2F2E8] text-[#0A6C3B] inline-flex items-center gap-1">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>新しい賞与</span>
            </button>
          </div>`;

        // History overview table when 2+ bonuses exist
        const historySummaryHTML =
          storedPlans.length >= 2
            ? `<details class="pt-3 border-t border-[#F1F3F5] group">
                <summary class="flex items-center justify-between cursor-pointer text-xs font-semibold text-[#374151]">
                  <span>過去のボーナス実績一覧（${storedPlans.length}回分）</span>
                  <i data-lucide="chevron-down" class="w-4 h-4 text-[#9CA3AF] transition-transform group-open:rotate-180"></i>
                </summary>
                <div class="mt-2.5 divide-y divide-[#F1F3F5]">
                  ${storedPlans
                    .map((p) => {
                      const pItems = Array.isArray(p.items) ? p.items : [];
                      const pTotal = Number(p.totalAmount) || 0;
                      const pActual = pItems.reduce((s, it) => s + getItemActual(it), 0);
                      const pSaveActual = pItems
                        .filter((it) => /貯蓄|防衛|投資|NISA|クッション/.test(String(it.name || '')))
                        .reduce((s, it) => s + getItemActual(it), 0);
                      const pSavePct = pTotal > 0 ? Math.round((pSaveActual / pTotal) * 100) : 0;
                      return `
                        <button type="button" class="select-bonus-plan-btn w-full text-left py-2.5 flex items-center justify-between gap-2 hover:bg-[#F7F8FA] rounded-lg px-1" data-id="${escapeHTML(p.id)}">
                          <div class="min-w-0">
                            <div class="text-xs font-bold text-[#111827] truncate">${escapeHTML(p.label || '賞与')}</div>
                            <div class="text-xs text-[#6B7280] num">手取 ${formatCurrency(pTotal)} / 貯蓄・投資 ${pSavePct}%</div>
                          </div>
                          <div class="text-right shrink-0">
                            <div class="num text-xs font-bold text-[#0A6C3B]">実績 ${formatCurrency(pActual)}</div>
                            <div class="num text-xs text-[#6B7280]">${pTotal > 0 ? Math.round((pActual / pTotal) * 100) : 0}% 消化</div>
                          </div>
                        </button>`;
                    })
                    .join('')}
                </div>
              </details>`
            : '';

        return `
      <section class="card-surface p-5 space-y-4" aria-label="ボーナスの使い道・予算と実績">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-[#111827]">ボーナスの使い道・予算 vs 実績</h3>
            <p class="text-xs text-[#6B7280] mt-0.5">各ボーナスの配分予算と実際の使用履歴を記録・見返し</p>
          </div>
          ${
            items.length > 0
              ? `<span class="num text-xs font-semibold shrink-0 ${unallocated === 0 ? 'text-[#0A6C3B]' : unallocated < 0 ? 'text-red-600' : 'text-amber-700'}">
                  ${unallocated === 0 ? '全額割振済' : unallocated > 0 ? `未割振 ${formatCurrency(unallocated)}` : `${formatCurrency(Math.abs(unallocated))} 超過`}
                </span>`
              : ''
          }
        </div>

        ${planTabsHTML}

        <form id="bonus-plan-gen-form" class="space-y-2.5">
          <div class="grid grid-cols-12 gap-2">
            <div class="col-span-5 relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#9CA3AF] num">¥</span>
              <input type="number" id="bonus-plan-amount" inputmode="numeric" value="${defaultBonusAmt}" placeholder="手取り額" class="num w-full pl-7 pr-2 py-3 rounded-xl text-sm font-bold bg-[#F7F8FA] text-[#111827]" required>
            </div>
            <button type="button" id="bonus-voice-btn" ${isBonusLoading ? 'disabled' : ''} class="col-span-7 py-3 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 ${
              isBonusRec
                ? 'bg-red-600 text-white mic-recording'
                : 'bg-[#E6F4EC] hover:bg-[#D5ECDF] text-[#0A6C3B]'
            }">
              <i data-lucide="${isBonusRec ? 'square' : 'mic'}" class="w-4 h-4 shrink-0"></i>
              <span>${isBonusRec ? '停止して配分を相談' : '声でもっちに相談'}</span>
            </button>
          </div>
          <textarea id="bonus-plan-wishes" rows="2" placeholder="声で話した内容や希望が入ります（例：車検に10万、旅行に5万、残りは貯金とふるさと納税にしたい）" class="w-full p-3 rounded-xl text-sm bg-[#F7F8FA] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]">${escapeHTML(bonusUiState?.draftWishes ?? bPlan?.wishes ?? '')}</textarea>
          <div class="grid grid-cols-2 gap-2">
            <button type="submit" data-mode="quick" ${isBonusLoading ? 'disabled' : ''} class="bonus-gen-btn bg-[#F7F8FA] hover:bg-[#ECEFF3] text-[#111827] py-2.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50">
              おすすめ自動配分
            </button>
            <button type="submit" data-mode="ai" ${isBonusLoading ? 'disabled' : ''} class="bonus-gen-btn bg-[#0A6C3B] hover:bg-[#07532D] text-white py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50">
              <i data-lucide="${isBonusLoading ? 'loader-2' : 'sparkles'}" class="w-3.5 h-3.5 ${isBonusLoading ? 'animate-spin' : ''}"></i>
              <span>${isBonusLoading ? 'もっちが作戦立案中...' : 'テキストでAI配分'}</span>
            </button>
          </div>
        </form>

        ${
          items.length > 0
            ? `<div class="space-y-3.5 pt-3 border-t border-[#F1F3F5]">
                ${donutChartHTML}
                ${
                  bPlan.headline
                    ? `<div class="bg-[#EFF7F2] rounded-2xl p-3.5 space-y-1">
                        <div class="text-xs font-bold text-[#0A6C3B]">もっちの作戦メモ</div>
                        <p class="text-sm font-semibold text-[#111827] leading-snug">${escapeHTML(bPlan.headline)}</p>
                        ${bPlan.rule ? `<p class="text-xs text-[#4B5563] leading-relaxed">${escapeHTML(bPlan.rule)}</p>` : ''}
                      </div>`
                    : ''
                }
                <div class="divide-y divide-[#F1F3F5]">
                  ${items
                    .map((it, idx) => {
                      const budgetVal = Number(it.amount) || 0;
                      const actualVal = getItemActual(it);
                      const usages = Array.isArray(it.usages) ? it.usages : [];
                      const budgetPct = allocatedSum > 0 ? Math.round((budgetVal / allocatedSum) * 100) : 0;
                      const fillPct = budgetVal > 0 ? Math.min(100, Math.round((actualVal / budgetVal) * 100)) : 0;
                      const isOver = actualVal > budgetVal && budgetVal > 0;
                      const remainVal = budgetVal - actualVal;
                      const col = pieColors[idx % pieColors.length];
                      return `
                    <div class="py-3 space-y-2">
                      <div class="flex items-start justify-between gap-2">
                        <label class="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                          <input type="checkbox" class="bonus-item-done w-4 h-4 mt-1 rounded text-[#0A6C3B] shrink-0" data-id="${escapeHTML(it.id)}" ${it.done ? 'checked' : ''}>
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5">
                              <span class="w-2 h-2 rounded-full shrink-0" style="background:${col}"></span>
                              <span class="text-sm font-semibold ${it.done ? 'line-through text-[#9CA3AF]' : 'text-[#111827]'} truncate">${escapeHTML(it.name)}</span>
                            </div>
                            <div class="text-xs text-[#6B7280] num mt-0.5">
                              予算 ${formatCurrency(budgetVal)}（${budgetPct}%） / 実績 <strong class="${isOver ? 'text-red-600' : 'text-[#0A6C3B]'}">${formatCurrency(actualVal)}</strong>${remainVal !== 0 ? `（${remainVal > 0 ? `残${formatCurrency(remainVal)}` : `${formatCurrency(Math.abs(remainVal))}超過`}）` : '（完了）'}
                            </div>
                          </div>
                        </label>
                        <div class="flex items-center gap-1 shrink-0">
                          <button type="button" class="open-bonus-usage-btn px-2.5 py-1.5 rounded-lg bg-[#EFF7F2] hover:bg-[#E2F2E8] text-[#0A6C3B] text-xs font-semibold" data-id="${escapeHTML(it.id)}">
                            + 実績
                          </button>
                          <button type="button" class="edit-bonus-item-btn p-1.5 rounded-lg bg-[#F7F8FA] hover:bg-[#ECEFF3] text-[#6B7280]" data-id="${escapeHTML(it.id)}" aria-label="予算額を編集">
                            <i data-lucide="pencil" class="w-3.5 h-3.5 pointer-events-none"></i>
                          </button>
                          <button type="button" class="del-bonus-item-btn text-[#9CA3AF] hover:text-red-600 p-1.5" data-id="${escapeHTML(it.id)}" aria-label="削除">
                            <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
                          </button>
                        </div>
                      </div>
                      <div class="pl-6 space-y-1.5">
                        <div class="w-full h-1.5 bg-[#F1F3F5] rounded-full overflow-hidden">
                          <div class="h-full rounded-full transition-all" style="width:${fillPct}%; background:${isOver ? '#DC2626' : col}"></div>
                        </div>
                        ${
                          usages.length > 0
                            ? `<div class="space-y-1 pt-0.5">
                                ${usages
                                  .map(
                                    (u) => `
                                  <div class="flex items-center justify-between gap-2 text-xs bg-[#F7F8FA] rounded-lg px-2.5 py-1.5">
                                    <span class="text-[#4B5563] truncate">
                                      <span class="num text-[#9CA3AF] mr-1.5">${escapeHTML((u.date || '').slice(5).replace('-', '/'))}</span>
                                      ${escapeHTML(u.memo || it.name)}
                                    </span>
                                    <span class="flex items-center gap-1.5 shrink-0">
                                      <span class="num font-semibold text-[#111827]">${formatCurrency(u.amount)}</span>
                                      <button type="button" class="del-bonus-usage-btn text-[#9CA3AF] hover:text-red-600" data-item-id="${escapeHTML(it.id)}" data-usage-id="${escapeHTML(u.id)}" aria-label="実績を削除">
                                        <i data-lucide="x" class="w-3.5 h-3.5 pointer-events-none"></i>
                                      </button>
                                    </span>
                                  </div>`
                                  )
                                  .join('')}
                              </div>`
                            : ''
                        }
                      </div>
                    </div>`;
                    })
                    .join('')}
                </div>

                <!-- Fixed non-overflowing Add Row -->
                <form id="add-bonus-item-form" class="pt-3 border-t border-[#F1F3F5] grid grid-cols-12 gap-2">
                  <input type="text" id="new-bonus-item-name" placeholder="枠を追加（例：旅行積立）" class="col-span-6 min-w-0 p-2.5 rounded-xl text-xs bg-[#F7F8FA]" required>
                  <input type="number" id="new-bonus-item-amt" inputmode="numeric" placeholder="金額" class="col-span-3 min-w-0 num p-2.5 rounded-xl text-xs font-semibold bg-[#F7F8FA]" required>
                  <button type="submit" class="col-span-3 bg-[#111827] hover:bg-[#1F2937] text-white py-2.5 rounded-xl text-xs font-semibold">追加</button>
                </form>

                <!-- Actionable Execution Bar -->
                <div class="pt-3 border-t border-[#F1F3F5] space-y-2">
                  <div class="text-xs font-medium text-[#6B7280]">決めた配分をそのまま実行にうつす</div>
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" id="bonus-push-todoist-btn" class="bg-[#EFF7F2] hover:bg-[#E2F2E8] text-[#0A6C3B] py-2.5 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors">
                      <i data-lucide="list-checks" class="w-4 h-4 shrink-0"></i>
                      <span>実行タスクへ登録</span>
                    </button>
                    <button type="button" id="bonus-apply-kakeibo-btn" class="bg-[#F7F8FA] hover:bg-[#ECEFF3] text-[#111827] py-2.5 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors">
                      <i data-lucide="calendar-plus" class="w-4 h-4 shrink-0"></i>
                      <span>特別収支へ反映</span>
                    </button>
                  </div>
                </div>
                ${historySummaryHTML}
              </div>`
            : historySummaryHTML
        }
      </section>`;
      })()}

      <!-- 1-Month Advance Buffer -->
      <section class="card-surface p-5 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-[#111827] inline-flex items-center">
            <span>残業代貯蓄（1ヶ月前払いクッション）</span>
            ${renderInfoBtn('overtime_buffer', '残業代貯蓄')}
          </h3>
          <span class="num text-base font-bold text-[#0A6C3B]">${defense.bufferProgressPct}%</span>
        </div>
        <div class="w-full h-1.5 bg-[#EEF0F4] rounded-full overflow-hidden">
          <div class="h-full bg-[#0A6C3B] rounded-full transition-all" style="width: ${defense.bufferProgressPct}%"></div>
        </div>
        <div class="flex justify-between text-xs text-[#6B7280] num">
          <span>累計 <strong class="text-[#111827] font-semibold">${formatCurrency(defense.totalOvertimeSaved)}</strong></span>
          <span>目標 ${formatCurrency(defense.overtimeBufferTarget)}</span>
        </div>
      </section>

      <!-- Base Salary Defense Config with Info Icons -->
      <section class="card-surface p-5 space-y-4">
        <h3 class="text-base font-bold text-[#111827]">基本給オンリー防衛ライン</h3>
        <form id="income-profile-form" class="space-y-4">
          <div>
            <label class="flex items-center text-xs font-medium text-[#6B7280] mb-1.5">
              <span>残業ゼロ時の基本給手取り（月額）</span>
              ${renderInfoBtn('base_salary', '基本給手取り')}
            </label>
            <input type="number" id="prof-base-salary" value="${defense.baseSalaryNet}" class="num w-full p-3.5 rounded-2xl text-base font-semibold bg-[#F7F8FA] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="flex items-center text-xs font-medium text-[#6B7280] mb-1.5">
                <span>先取り貯蓄（月額）</span>
                ${renderInfoBtn('preemptive_savings', '先取り貯蓄')}
              </label>
              <input type="number" id="prof-preemptive-savings" value="${defense.preemptiveSavings}" class="num w-full p-3.5 rounded-2xl text-base font-semibold bg-[#F7F8FA] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required />
            </div>
            <div>
              <label class="flex items-center text-xs font-medium text-[#6B7280] mb-1.5">
                <span>前払い目標額</span>
                ${renderInfoBtn('buffer_target', '前払い目標額')}
              </label>
              <input type="number" id="prof-buffer-target" value="${defense.overtimeBufferTarget}" class="num w-full p-3.5 rounded-2xl text-base font-semibold bg-[#F7F8FA] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required />
            </div>
          </div>
          <div class="px-4 py-3 rounded-2xl bg-[#EFF7F2] flex items-center justify-between text-xs text-[#374151]">
            <span>残業ゼロ変動費上限</span>
            <strong class="num text-base font-bold text-[#0A6C3B]">${formatCurrency(defense.baseSalaryLivingCap)} <span class="text-xs font-normal text-[#6B7280]">/ 月</span></strong>
          </div>
          <button type="submit" class="w-full bg-[#111827] hover:bg-[#1F2937] text-white py-3.5 rounded-2xl text-sm font-semibold transition-colors">防衛ラインを保存</button>
        </form>
      </section>

      <!-- Monthly Salary Records -->
      <section class="card-surface p-5 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-[#111827]">${targetYear}年 給料実績</h3>
          <button type="button" id="open-salary-modal-btn" class="bg-[#EFF7F2] hover:bg-[#E2F2E8] text-[#0A6C3B] text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors">給料を追加</button>
        </div>
        <div class="divide-y divide-[#F1F3F5]">
          ${
            salaryInYear.length
              ? salaryInYear
                  .map(
                    (r) => `
                <div class="py-3 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-sm font-semibold text-[#111827] flex items-center gap-2">
                      <span>${escapeHTML(r.monthKey)}${r.isBonus ? '（賞与）' : ''}</span>
                      ${r.netPay ? `<span class="num text-xs text-[#0A6C3B] font-semibold">手取 ${formatCurrency(r.netPay)}</span>` : ''}
                      ${r.overtimeHours ? `<span class="num text-xs text-[#6B7280]">残業 ${escapeHTML(r.overtimeHours)}</span>` : ''}
                    </div>
                    <div class="text-xs text-[#6B7280] num mt-0.5">基本給 ${formatCurrency(r.baseNet)} / 残業代貯蓄 +${formatCurrency((r.overtimeNet || 0) + (r.bonusNet || 0))}</div>
                  </div>
                  <button type="button" class="del-salary-record-btn text-[#9CA3AF] hover:text-red-600 p-1.5 shrink-0" data-id="${escapeHTML(r.id)}" aria-label="削除">
                    <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
                  </button>
                </div>`
                  )
                  .join('')
              : `<div class="py-4 text-center text-sm text-[#6B7280]">記録がありません</div>`
          }
        </div>
      </section>

      <!-- Fixed Costs Inline (With Edit Amount: This Month vs Next Month!) -->
      <section class="card-surface p-5 space-y-3.5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-[#111827]">毎月の固定費</h3>
          <span class="num text-sm font-semibold text-[#4B5563]">月 ${formatCurrency(fixedTotalMonth)}</span>
        </div>
        <div class="divide-y divide-[#F1F3F5]">
          ${(appData.fixedCosts || [])
            .map((fc) => {
              const hasScheduled = fc.scheduledAmount != null && fc.scheduledFromCycle;
              return `
            <div class="py-3 flex justify-between items-center gap-2">
              <div class="min-w-0 flex-1">
                <div class="text-sm font-semibold text-[#111827] truncate">${escapeHTML(fc.name)}</div>
                <div class="text-xs text-[#6B7280] mt-0.5">
                  ${fc.withdrawalDay === 99 ? '月末' : fc.withdrawalDay + '日'}引落
                  ${hasScheduled ? `<span class="text-[#0A6C3B] font-medium ml-2 num">${escapeHTML(fc.scheduledFromCycle)}度〜 ${formatCurrency(fc.scheduledAmount)}</span>` : ''}
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <span class="num text-[15px] font-semibold text-[#111827] mr-1.5">${formatCurrency(fc.amount)}</span>
                <button type="button" class="edit-fixed-btn text-[#6B7280] hover:text-[#111827] hover:bg-[#F7F8FA] p-2 rounded-lg transition-colors" data-id="${escapeHTML(fc.id)}" aria-label="固定費を変更">
                  <i data-lucide="pencil" class="w-4 h-4 pointer-events-none"></i>
                </button>
                <button type="button" class="del-fixed-btn text-[#9CA3AF] hover:text-red-600 hover:bg-red-50 p-2 rounded-lg transition-colors" data-id="${escapeHTML(fc.id)}" aria-label="削除">
                  <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
            </div>`;
            })
            .join('') || '<div class="py-4 text-center text-sm text-[#6B7280]">固定費なし</div>'}
        </div>
        <form id="add-fixed-form" class="pt-3 border-t border-[#F1F3F5] space-y-2.5">
          <input type="text" id="new-fixed-name" placeholder="固定費名を追加" class="w-full p-3 rounded-xl text-sm bg-[#F7F8FA] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required />
          <div class="grid grid-cols-2 gap-2.5">
            <input type="number" id="new-fixed-amount" placeholder="月額" class="num p-3 rounded-xl text-sm font-semibold bg-[#F7F8FA] focus:outline-none focus:ring-2 focus:ring-[#0A6C3B]" required />
            <select id="new-fixed-day" class="p-3 rounded-xl text-sm bg-[#F7F8FA]" required>
              <option value="25">25日引落</option>
              ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}日引落</option>`).join('')}
              <option value="99">月末引落</option>
            </select>
          </div>
          <button type="submit" class="w-full bg-[#111827] hover:bg-[#1F2937] text-white py-3 rounded-xl text-sm font-semibold transition-colors">固定費を追加</button>
        </form>
      </section>

      <!-- Special Transactions Inline -->
      <section class="card-surface p-5 space-y-3.5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-[#111827]">${targetYear}年 特別収支</h3>
          <span class="num text-sm font-semibold text-[#4B5563]">差引 ${formatCurrency(yearSpecialInc - yearSpecialExp)}</span>
        </div>
        <div class="divide-y divide-[#F1F3F5]">
          ${
            specialInYear
              .map(
                (st) => `
              <div class="py-3 flex justify-between items-center gap-2">
                <div class="min-w-0">
                  <div class="text-sm font-semibold text-[#111827] truncate">${st.month}月  ${escapeHTML(st.name)}</div>
                  ${st.memo ? `<div class="text-xs text-[#6B7280] truncate mt-0.5">${escapeHTML(st.memo)}</div>` : ''}
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <span class="num text-[15px] font-semibold ${st.type === 'income' ? 'text-blue-600' : 'text-red-600'} mr-1">${st.type === 'income' ? '+' : '-'}${formatCurrency(st.amount)}</span>
                  <button type="button" class="edit-special-btn text-[#6B7280] hover:text-[#111827] p-1.5" data-id="${st.id}" aria-label="編集"><i data-lucide="pencil" class="w-4 h-4 pointer-events-none"></i></button>
                  <button type="button" class="del-special-btn text-[#9CA3AF] hover:text-red-600 p-1.5" data-id="${st.id}" aria-label="削除"><i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i></button>
                </div>
              </div>`
              )
              .join('') || '<div class="py-4 text-center text-sm text-[#6B7280]">登録されていません</div>'
          }
        </div>
        <form id="add-special-form" class="pt-3 border-t border-[#F1F3F5] space-y-2.5">
          <input type="hidden" id="st-year" value="${targetYear}">
          <div class="grid grid-cols-2 gap-2.5">
            <select id="st-month" class="p-3 rounded-xl text-sm bg-[#F7F8FA]">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}月</option>`).join('')}</select>
            <select id="st-type" class="p-3 rounded-xl text-sm bg-[#F7F8FA]"><option value="expense">特別支出</option><option value="income">特別収入</option></select>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <input type="text" id="st-name" placeholder="項目名" class="p-3 rounded-xl text-sm bg-[#F7F8FA]" required />
            <input type="number" id="st-amount" placeholder="金額" class="num p-3 rounded-xl text-sm font-semibold bg-[#F7F8FA]" required />
          </div>
          <input type="text" id="st-memo" placeholder="メモ（任意）" class="w-full p-3 rounded-xl text-sm bg-[#F7F8FA]" />
          <button type="submit" class="w-full bg-[#111827] hover:bg-[#1F2937] text-white py-3 rounded-xl text-sm font-semibold transition-colors">特別収支を追加</button>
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
    <section class="card-surface px-4 py-3.5 flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <button type="button" class="yearly-year-btn hover:bg-[#F7F8FA] p-1.5 rounded-lg text-[#4B5563]" data-delta="-1" aria-label="前年">
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
        </button>
        <span class="text-base font-bold text-[#111827] px-1">${targetYear}年</span>
        <button type="button" class="yearly-year-btn hover:bg-[#F7F8FA] p-1.5 rounded-lg text-[#4B5563]" data-delta="1" aria-label="翌年">
          <i data-lucide="chevron-right" class="w-4 h-4"></i>
        </button>
      </div>
      <div class="text-right">
        <div class="text-xs text-[#6B7280]">変動費 月平均 / -1万目標</div>
        <div class="num text-[15px] font-bold text-[#111827] mt-0.5">
          ${formatCurrency(yearAvgStats.avgMonthlyVariable)} <span class="text-[#0A6C3B]">/ ${formatCurrency(yearAvgStats.targetMonthlyBudget)}</span>
        </div>
      </div>
    </section>

    <!-- 3 Clean Segmented Sub-tabs -->
    <div class="grid grid-cols-3 gap-1 bg-[#ECEFF3] p-1 rounded-2xl">
      ${tabs
        .map(
          (t) => `
        <button type="button" class="yearly-subtab-btn py-2 px-1 rounded-xl text-sm font-semibold transition-all ${
          subTab === t.id ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280] hover:text-[#111827]'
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
