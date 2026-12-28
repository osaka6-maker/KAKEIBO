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

const renderNoSpendIconHTML = () => `
  <span class="w-5 h-5 rounded-full bg-[#0A6C3B] flex items-center justify-center text-white" aria-label="支出ゼロの日">
    <i data-lucide="check" class="w-3 h-3 stroke-[2.5]"></i>
  </span>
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
      const col = idx === 0 ? 'text-red-500' : idx === 6 ? 'text-blue-600' : 'text-[#9CA3AF]';
      return `<div class="text-center text-xs font-medium py-1.5 ${col}">${w}</div>`;
    })
    .join('');

  const blankCell = `<div class="h-14 rounded-xl"></div>`;

  const dayCellsHTML = days
    .map((d, idx) => {
      const isSelected = d.dateKey === activeDateKey;
      const showMonthTag = idx === 0 || d.day === 1;
      const dateLabel = showMonthTag ? `${d.month}/${d.day}` : String(d.day);
      const dowColor =
        d.dow === 0 ? 'text-red-500' : d.dow === 6 ? 'text-blue-600' : 'text-[#374151]';

      const activeUpcoming = d.upcomingEvents.filter((ev) => ev.included !== false && !ev.settledExpenseId);
      const upcomingTotal = activeUpcoming.reduce((s, ev) => s + (Number(ev.estimatedAmount) || 0), 0);
      const hasAnyUpcoming = activeUpcoming.length > 0;

      let cellBg = 'bg-[#F7F8FA] hover:bg-[#EFF1F5]';
      if (d.isFuture && hasAnyUpcoming) {
        cellBg = 'bg-[#FEF8EB] hover:bg-[#FDEFD1]';
      } else if (d.isNoSpend) {
        cellBg = 'bg-[#EFF7F2] hover:bg-[#E2F2E8]';
      } else if (d.isFuture) {
        cellBg = 'bg-transparent hover:bg-[#F7F8FA]';
      }

      const ringClass = isSelected
        ? 'ring-2 ring-[#111827]'
        : d.isToday
          ? 'ring-1.5 ring-[#0A6C3B]'
          : '';

      let bottomHTML = '';
      if (d.isFuture && hasAnyUpcoming) {
        bottomHTML = `<span class="num text-xs font-semibold ${upcomingTotal > 0 ? 'text-amber-700' : 'text-amber-600'} leading-none tracking-tighter">${formatCompactPlan(upcomingTotal)}</span>`;
      } else if (d.isNoSpend) {
        bottomHTML =
          hasAnyUpcoming && upcomingTotal > 0
            ? `<span class="num text-xs font-semibold text-amber-700 leading-none tracking-tighter">${formatCompactPlan(upcomingTotal)}</span>`
            : renderNoSpendIconHTML();
      } else if (!d.isFuture && d.variableTotal > 0) {
        const amtColor = d.variableTotal >= 5000 ? 'text-red-600' : 'text-[#111827]';
        bottomHTML = `<span class="num text-xs font-semibold ${amtColor} leading-none tracking-tighter">${formatCompactYen(d.variableTotal)}</span>`;
      } else {
        bottomHTML = `<span class="text-xs text-[#D1D5DB]">-</span>`;
      }

      return `
        <button type="button" class="cal-day-btn h-14 rounded-xl p-1.5 flex flex-col items-center justify-between transition-all ${cellBg} ${ringClass}" data-date="${d.dateKey}">
          <span class="num text-xs font-medium leading-none ${d.isFuture && !hasAnyUpcoming ? 'text-[#9CA3AF]' : dowColor}">${dateLabel}</span>
          <div class="flex items-center justify-center w-full">${bottomHTML}</div>
        </button>`;
    })
    .join('');

  const cleanTitle = (str) =>
    String(str || '').replace(/\s*\(VISA自動\)\s*/g, '').replace(/／ＮＦＣ$/g, '').trim();

  const cyclePlans = days.flatMap((d) =>
    d.upcomingEvents.map((ev) => ({ ...ev, dateKey: d.dateKey }))
  );

  const renderPlanRows = (events) =>
    events
      .map((ev) => {
        const isSettled = Boolean(ev.settledExpenseId);
        const included = !isSettled && ev.included !== false;
        return `
          <div class="py-3 px-4 ${isSettled ? 'bg-[#EFF7F2]' : 'bg-[#FEF8EB]'} rounded-2xl flex items-center justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="text-xs font-medium ${isSettled ? 'text-[#0A6C3B]' : 'text-amber-700'}">
                ${escapeHTML(formatDateJapanese(ev.date))}${isSettled ? ' ・ 実績記録済' : ' の出費予定'}
              </div>
              <div class="text-sm font-semibold ${isSettled || !included ? 'text-[#9CA3AF] line-through' : 'text-[#111827]'} truncate mt-0.5">${escapeHTML(ev.title)}</div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              ${
                !isSettled
                  ? `<button type="button" class="settle-cal-event-btn h-8 px-2.5 rounded-lg bg-[#0A6C3B] hover:bg-[#07532D] text-white text-xs font-semibold transition-colors" data-id="${escapeHTML(ev.id)}">実績記録</button>`
                  : ''
              }
              <button type="button" class="edit-cal-amount-btn h-8 num text-sm font-semibold px-2 rounded-lg bg-white flex items-center gap-1 shadow-xs ${
                included ? 'text-amber-800 hover:bg-amber-50' : 'text-[#9CA3AF] line-through'
              }" data-id="${escapeHTML(ev.id)}">
                <span>${formatCurrency(ev.estimatedAmount || 0)}</span>
                <i data-lucide="pencil" class="w-3.5 h-3.5 pointer-events-none text-amber-600/70"></i>
              </button>
              <button type="button" class="toggle-cal-include-btn w-8 h-8 rounded-lg flex items-center justify-center ${
                included ? 'text-[#0A6C3B] hover:bg-white/70' : 'text-[#9CA3AF] hover:bg-white/70'
              }" data-id="${escapeHTML(ev.id)}" aria-label="見込み出費に含める切替">
                <i data-lucide="${included ? 'eye' : 'eye-off'}" class="w-4 h-4 pointer-events-none"></i>
              </button>
              <button type="button" class="del-cal-event-btn w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-red-600 hover:bg-white/70" data-id="${escapeHTML(ev.id)}" aria-label="予定を削除">
                <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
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
        <div class="divide-y divide-[#F1F3F5] rounded-2xl bg-[#F7F8FA] overflow-hidden">
          ${selectedDay.items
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
                : `<span class="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563]"><span class="w-2 h-2 rounded-full" style="background:${style.bar}"></span>${escapeHTML(catName)}</span>`;

              return `
                <button type="button" class="edit-exp-btn w-full text-left py-3 px-4 hover:bg-white/70 flex items-center justify-between gap-2.5 transition-colors" style="border-left: 3px solid ${style.bar}" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}">
                  <div class="min-w-0 flex-1">
                    <div class="text-sm font-semibold text-[#111827] truncate">${escapeHTML(label)}</div>
                    <div class="mt-0.5">${catHTML}</div>
                  </div>
                  <span class="num text-sm font-semibold shrink-0 ${isIncome ? 'text-blue-600' : 'text-[#111827]'}">
                    ${isIncome ? '+' : '-'}${formatCurrency(exp.amount)}
                  </span>
                </button>`;
            })
            .join('')}
        </div>`);
    } else if (selectedDay.isNoSpend && selectedDay.upcomingEvents.length === 0) {
      parts.push(`
        <div class="py-4 px-4 flex items-center gap-3 bg-[#EFF7F2] rounded-2xl">
          ${renderNoSpendIconHTML()}
          <div class="text-sm font-semibold text-[#0A6C3B]">お金を使わなかった日（支出 ¥0）</div>
        </div>`);
    } else if (selectedDay.upcomingEvents.length === 0) {
      parts.push(`<div class="py-4 text-sm text-[#6B7280] text-center">この日の記録はありません</div>`);
    }
    detailBodyHTML = parts.join('');
  }

  return `
    <!-- No-Spend Day Streak KPI Bar -->
    <section class="card-surface p-5 grid grid-cols-3 divide-x divide-[#F1F3F5] text-center" aria-label="ノーマネーデー記録">
      <div class="px-1">
        <div class="text-xs text-[#6B7280]">支出ゼロの日</div>
        <div class="num text-2xl font-bold text-[#0A6C3B] mt-1">${calData.noSpendCount}<span class="text-xs font-medium text-[#6B7280] ml-0.5">日</span></div>
      </div>
      <div class="px-1">
        <div class="text-xs text-[#6B7280]">現在の連続</div>
        <div class="num text-2xl font-bold ${calData.currentStreak > 0 ? 'text-[#0A6C3B]' : 'text-[#111827]'} mt-1">${calData.currentStreak}<span class="text-xs font-medium text-[#6B7280] ml-0.5">日連続</span></div>
      </div>
      <div class="px-1">
        <div class="text-xs text-[#6B7280]">今月度の最長</div>
        <div class="num text-2xl font-bold text-[#111827] mt-1">${calData.longestStreak}<span class="text-xs font-medium text-[#6B7280] ml-0.5">日</span></div>
      </div>
    </section>

    <!-- 16th-to-15th Cycle Calendar Grid -->
    <section class="card-surface p-4" aria-label="日別支出カレンダー">
      <div class="flex items-center justify-between px-1.5 mb-2.5">
        <span class="text-xs font-medium text-[#6B7280]">${formatDate(cycle.startDate).slice(5).replace('-', '/')} 〜 ${formatDate(cycle.endDate).slice(5).replace('-', '/')}</span>
        <div class="flex items-center gap-3.5 text-xs font-medium">
          <span class="flex items-center gap-1.5 text-[#0A6C3B]">
            <span class="inline-block w-2 h-2 rounded-full bg-[#0A6C3B]"></span>
            支出ゼロ
          </span>
          <span class="flex items-center gap-1.5 text-amber-700">
            <span class="inline-block w-2 h-2 rounded-full bg-amber-500"></span>
            予定出費
          </span>
        </div>
      </div>
      <div class="grid grid-cols-7 gap-1.5 mb-1">${weekdayHeaders}</div>
      <div class="grid grid-cols-7 gap-1.5">
        ${blankCell.repeat(leadingBlanks)}
        ${dayCellsHTML}
        ${blankCell.repeat(trailingBlanks)}
      </div>
    </section>

    <!-- Selected Day Detail -->
    ${
      selectedDay
        ? `<section class="card-surface p-5 space-y-3" aria-label="選択日の詳細">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-[#111827]">${escapeHTML(formatDateJapanese(selectedDay.dateKey))}</h3>
                ${
                  selectedDay.variableTotal > 0
                    ? `<span class="num text-xs font-medium text-[#6B7280]">変動費計 -${formatCurrency(selectedDay.variableTotal)}</span>`
                    : ''
                }
              </div>
              <button type="button" class="cal-add-for-day-btn bg-[#EFF7F2] hover:bg-[#E2F2E8] text-[#0A6C3B] text-xs font-semibold px-3.5 py-2 rounded-xl inline-flex items-center gap-1 transition-colors" data-date="${selectedDay.dateKey}">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>この日に記録</span>
              </button>
            </div>
            ${detailBodyHTML}
          </section>`
        : ''
    }

    <!-- Cycle Upcoming Spending Events -->
    ${
      cyclePlans.length > 0
        ? `<section class="card-surface p-5 space-y-3" aria-label="このサイクルの出費予定">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-[#111827]">この期間の出費予定</h3>
              <button type="button" id="quick-sync-gas-btn" class="text-xs font-medium text-[#6B7280] hover:text-[#111827] inline-flex items-center gap-1">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>同期</span>
              </button>
            </div>
            <div class="space-y-2.5">${renderPlanRows(cyclePlans)}</div>
          </section>`
        : ''
    }
  `;
};
