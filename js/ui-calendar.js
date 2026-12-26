import {
  computeCycleCalendarData,
  escapeHTML,
  formatCurrency,
  formatDate,
  formatDateJapanese,
  getCategoryStyle
} from './cycle.js';

const formatCompactYen = (amount) => {
  const n = Math.round(Number(amount) || 0);
  if (n >= 10000) {
    const man = (n / 10000).toFixed(1).replace(/\.0$/, '');
    return `${man}万`;
  }
  return `¥${n.toLocaleString('ja-JP')}`;
};

const formatCompactPlan = (amount) => {
  const n = Math.round(Number(amount) || 0);
  if (n >= 10000) {
    const man = (n / 10000).toFixed(1).replace(/\.0$/, '');
    return `予${man}万`;
  }
  if (n >= 1000 && n % 1000 === 0) {
    return `予${n / 1000}千`;
  }
  return `予${n.toLocaleString('ja-JP')}`;
};

const renderNoSpendBadgeSVG = () => `
  <svg viewBox="0 0 24 24" class="w-5 h-5 mx-auto" aria-label="支出ゼロの日">
    <circle cx="12" cy="12" r="10" fill="#0b6e4f"/>
    <path d="M7.5 12.4 L10.5 15.2 L16.8 9" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
`;

export const renderCalendarHTML = ({ summary, calendarEvents, selectedDate, getCategoryName }) => {
  const { cycle, cycleExpenses } = summary;
  const calData = computeCycleCalendarData({
    cycle,
    cycleExpenses,
    calendarEvents,
    todayInput: new Date()
  });

  const days = calData.days;
  const activeDateKey =
    selectedDate && days.some((d) => d.dateKey === selectedDate)
      ? selectedDate
      : (days.find((d) => d.isToday) || days[days.length - 1])?.dateKey || '';

  const selectedDay = days.find((d) => d.dateKey === activeDateKey) || days[0];

  const leadingBlanks = days.length > 0 ? days[0].dow : 0;
  const totalSlots = leadingBlanks + days.length;
  const trailingBlanks = (7 - (totalSlots % 7)) % 7;

  const weekdayHeaders = ['日', '月', '火', '水', '木', '金', '土']
    .map((w, idx) => {
      const col = idx === 0 ? 'text-red-500' : idx === 6 ? 'text-blue-600' : 'text-slate-500';
      return `<div class="text-center text-xs font-bold py-1 ${col}">${w}</div>`;
    })
    .join('');

  const blankCell = `<div class="h-14 rounded-xl bg-slate-50/60"></div>`;

  const dayCellsHTML = days
    .map((d, idx) => {
      const isSelected = d.dateKey === activeDateKey;
      const showMonthTag = idx === 0 || d.day === 1;
      const dateLabel = showMonthTag ? `${d.month}/${d.day}` : String(d.day);
      const dowColor =
        d.dow === 0 ? 'text-red-500' : d.dow === 6 ? 'text-blue-600' : 'text-slate-700';

      const activeUpcoming = d.upcomingEvents.filter((ev) => ev.included !== false);
      const upcomingTotal = activeUpcoming.reduce((s, ev) => s + (Number(ev.estimatedAmount) || 0), 0);
      const hasAnyUpcoming = d.upcomingEvents.length > 0;

      let cellBg = 'bg-white border-slate-100 hover:bg-slate-50';
      if (d.isFuture && hasAnyUpcoming) {
        cellBg = 'bg-amber-50/85 border-amber-300/90 hover:bg-amber-100/70';
      } else if (d.isNoSpend) {
        cellBg = 'bg-emerald-50/70 border-emerald-200/80 hover:bg-emerald-50';
      } else if (d.isFuture) {
        cellBg = 'bg-slate-50/70 border-slate-100';
      }

      const ringClass = isSelected
        ? 'ring-2 ring-slate-900 border-slate-900'
        : d.isToday
          ? 'ring-2 ring-[#0b6e4f]'
          : '';

      let bottomHTML = '';
      if (d.isFuture && hasAnyUpcoming) {
        bottomHTML = `<span class="num text-xs font-bold ${upcomingTotal > 0 ? 'text-amber-800' : 'text-amber-600'} leading-none tracking-tighter">${formatCompactPlan(upcomingTotal)}</span>`;
      } else if (d.isNoSpend) {
        bottomHTML = hasAnyUpcoming && upcomingTotal > 0
          ? `<span class="num text-xs font-bold text-amber-800 leading-none tracking-tighter">${formatCompactPlan(upcomingTotal)}</span>`
          : renderNoSpendBadgeSVG();
      } else if (!d.isFuture && d.variableTotal > 0) {
        const amtColor = d.variableTotal >= 5000 ? 'text-red-600' : 'text-slate-800';
        bottomHTML = `<span class="num text-xs font-bold ${amtColor} leading-none tracking-tighter">${formatCompactYen(d.variableTotal)}</span>`;
      } else {
        bottomHTML = `<span class="text-xs text-slate-300">-</span>`;
      }

      return `
        <button type="button" class="cal-day-btn h-14 rounded-xl border p-1 flex flex-col items-center justify-between transition-all ${cellBg} ${ringClass}" data-date="${d.dateKey}">
          <span class="num text-xs font-bold leading-none ${d.isFuture && !hasAnyUpcoming ? 'text-slate-400' : dowColor}">${dateLabel}</span>
          <div class="flex items-center justify-center w-full">${bottomHTML}</div>
        </button>`;
    })
    .join('');

  const cleanTitle = (str) =>
    String(str || '').replace(/\s*\(VISA自動\)\s*/g, '').replace(/／ＮＦＣ$/g, '').trim();

  // Upcoming spending plans across this cycle for quick access & editing
  const cyclePlans = days.flatMap((d) =>
    d.upcomingEvents.map((ev) => ({ ...ev, dateKey: d.dateKey }))
  );

  const renderPlanRows = (events) =>
    events
      .map((ev) => {
        const included = ev.included !== false;
        return `
          <div class="py-2.5 px-3 bg-amber-50/70 rounded-xl border border-amber-200/80 flex items-center justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="text-xs text-amber-800 font-bold">${escapeHTML(formatDateJapanese(ev.date))} の出費予定</div>
              <div class="text-sm font-bold text-slate-900 truncate mt-0.5">${escapeHTML(ev.title)}</div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" class="edit-cal-amount-btn num text-sm font-bold px-2.5 py-1.5 rounded-lg border flex items-center gap-1 ${
                included
                  ? 'bg-white text-amber-900 border-amber-300 hover:bg-amber-50'
                  : 'bg-white text-slate-400 line-through border-slate-200'
              }" data-id="${escapeHTML(ev.id)}">
                <span>${formatCurrency(ev.estimatedAmount || 0)}</span>
                <i data-lucide="pencil" class="w-3.5 h-3.5 pointer-events-none"></i>
              </button>
              <button type="button" class="toggle-cal-include-btn p-1.5 rounded-lg border ${
                included ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-slate-400 bg-white border-slate-200'
              }" data-id="${escapeHTML(ev.id)}" aria-label="見込み出費に含める切替">
                <i data-lucide="${included ? 'eye' : 'eye-off'}" class="w-4 h-4 pointer-events-none"></i>
              </button>
            </div>
          </div>`;
      })
      .join('');

  let detailBodyHTML = '';
  if (selectedDay) {
    const parts = [];
    if (selectedDay.upcomingEvents.length > 0) {
      parts.push(`<div class="space-y-2">${renderPlanRows(selectedDay.upcomingEvents)}</div>`);
    }
    if (selectedDay.items.length > 0) {
      parts.push(`
        <div class="divide-y divide-slate-100 rounded-xl border border-slate-100 overflow-hidden">
          ${selectedDay.items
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
                <button type="button" class="edit-exp-btn w-full text-left py-2.5 px-3 hover:bg-slate-50 flex items-center justify-between gap-2" style="border-left: 4px solid ${style.bar}" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}">
                  <div class="min-w-0 flex-1">
                    <div class="text-sm font-bold text-slate-900 truncate">${escapeHTML(label)}</div>
                    <div class="mt-0.5">${catBadgeHTML}</div>
                  </div>
                  <span class="num text-sm font-bold shrink-0 ${isIncome ? 'text-blue-700' : 'text-slate-900'}">
                    ${isIncome ? '+' : '-'}${formatCurrency(exp.amount)}
                  </span>
                </button>`;
            })
            .join('')}
        </div>`);
    } else if (selectedDay.isNoSpend && selectedDay.upcomingEvents.length === 0) {
      parts.push(`
        <div class="py-3.5 px-3 flex items-center gap-3 bg-emerald-50/60 rounded-xl border border-emerald-200/70">
          <div class="shrink-0">${renderNoSpendBadgeSVG()}</div>
          <div class="text-sm font-bold text-emerald-900">お金を使わなかった日（支出 ¥0）</div>
        </div>`);
    } else if (selectedDay.upcomingEvents.length === 0) {
      parts.push(`<div class="py-3 text-sm text-slate-500 text-center">この日の記録はありません</div>`);
    }
    detailBodyHTML = parts.join('');
  }

  return `
    <!-- No-Spend Day Streak KPI Bar -->
    <section class="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm grid grid-cols-3 divide-x divide-slate-100 text-center" aria-label="ノーマネーデー記録">
      <div class="px-1">
        <div class="text-xs text-slate-500">支出ゼロの日</div>
        <div class="num text-xl font-bold text-emerald-700 mt-0.5">${calData.noSpendCount}<span class="text-xs font-medium text-slate-500 ml-0.5">日</span></div>
      </div>
      <div class="px-1">
        <div class="text-xs text-slate-500">現在の連続</div>
        <div class="num text-xl font-bold ${calData.currentStreak > 0 ? 'text-[#0b6e4f]' : 'text-slate-700'} mt-0.5">${calData.currentStreak}<span class="text-xs font-medium text-slate-500 ml-0.5">日連続</span></div>
      </div>
      <div class="px-1">
        <div class="text-xs text-slate-500">今月度の最長</div>
        <div class="num text-xl font-bold text-slate-900 mt-0.5">${calData.longestStreak}<span class="text-xs font-medium text-slate-500 ml-0.5">日</span></div>
      </div>
    </section>

    <!-- 16th-to-15th Cycle Calendar Grid -->
    <section class="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm" aria-label="日別支出カレンダー">
      <div class="flex items-center justify-between px-1 mb-2">
        <span class="text-xs font-bold text-slate-700">${formatDate(cycle.startDate).slice(5)} 〜 ${formatDate(cycle.endDate).slice(5)}</span>
        <div class="flex items-center gap-3 text-xs font-bold">
          <span class="flex items-center gap-1 text-emerald-800">
            <span class="inline-block w-2.5 h-2.5 rounded-full bg-[#0b6e4f]"></span>
            支出ゼロ
          </span>
          <span class="flex items-center gap-1 text-amber-800">
            <span class="inline-block w-2.5 h-2.5 rounded-full bg-amber-500"></span>
            予定出費
          </span>
        </div>
      </div>
      <div class="grid grid-cols-7 gap-1 mb-1">${weekdayHeaders}</div>
      <div class="grid grid-cols-7 gap-1">
        ${blankCell.repeat(leadingBlanks)}
        ${dayCellsHTML}
        ${blankCell.repeat(trailingBlanks)}
      </div>
    </section>

    <!-- Selected Day Detail -->
    ${
      selectedDay
        ? `<section class="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm space-y-2.5" aria-label="選択日の詳細">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-slate-900">${escapeHTML(formatDateJapanese(selectedDay.dateKey))}</h3>
                ${
                  selectedDay.variableTotal > 0
                    ? `<span class="num text-xs font-bold text-slate-500">変動費計 -${formatCurrency(selectedDay.variableTotal)}</span>`
                    : ''
                }
              </div>
              <button type="button" class="cal-add-for-day-btn bg-[#0b6e4f] hover:bg-[#07503a] text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1" data-date="${selectedDay.dateKey}">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>この日に記録</span>
              </button>
            </div>
            ${detailBodyHTML}
          </section>`
        : ''
    }

    <!-- Cycle Upcoming Spending Events Summary (All Editable!) -->
    ${
      cyclePlans.length > 0
        ? `<section class="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm space-y-2.5" aria-label="このサイクルの出費予定">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-slate-900">この期間の出費予定（金額タップで変更）</h3>
              <button type="button" id="quick-sync-gas-btn" class="text-xs font-bold text-slate-500 underline">同期</button>
            </div>
            <div class="space-y-2">${renderPlanRows(cyclePlans)}</div>
          </section>`
        : ''
    }
  `;
};
