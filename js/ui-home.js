import { escapeHTML, formatCurrency, formatDate } from './cycle.js';
import { renderMascotSVG } from './mascot.js';

export const renderHomeHTML = ({ summary, pendingReviewCount = 0 }) => {
  const {
    cycle,
    daysInfo,
    budgetMode,
    effectiveBudget,
    variableExpense,
    trueRemaining,
    dailyAllowance,
    ratio,
    status,
    reserves,
    calendar,
    smallTreats,
    defense,
    savedResistedTotal
  } = summary;

  const heroClass =
    status === 'danger' ? 'hero-card-danger' : status === 'warn' ? 'hero-card-warn' : 'hero-card-good';
  const pct = Math.max(0, Math.min(100, ratio * 100));
  const reservedAndCalendar = reserves.totalRemaining + calendar.inCycleTotal;

  const modeLabel =
    budgetMode === 'base_salary'
      ? '基本給オンリー枠'
      : budgetMode === 'goal'
        ? '月平均-1万円目標'
        : '設定予算ベース';

  const mascotMood = status === 'danger' ? 'strict' : status === 'warn' ? 'thinking' : 'normal';
  const mascotShortLine =
    status === 'danger'
      ? '残高ピンチだよ。買う前にもっちに相談してね'
      : smallTreats.cycleCount >= 3
        ? `今月小さな贅沢が${smallTreats.cycleCount}回。買う前に見せてね`
        : '買うか迷ったらタップしてもっちに聞いてね';

  const shieldBadgeStyle = {
    safe: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    warn: 'bg-amber-50 text-amber-800 border-amber-200',
    danger: 'bg-red-50 text-red-700 border-red-200',
    unconfigured: 'bg-slate-100 text-slate-600 border-slate-200'
  }[defense.shieldStatus] || 'bg-slate-100 text-slate-600 border-slate-200';

  // Compact 2x2 grid for monthly unfixed-date reserves (all 4 visible without scrolling!)
  const reservesGridHTML = reserves.items.length
    ? reserves.items
        .map((r) => {
          const fillPct = r.budget > 0 ? Math.min(100, Math.round((r.actualSpent / r.budget) * 100)) : 0;
          const shortName = r.name.replace(/（.*?）/g, '');
          return `
            <button type="button" class="toggle-reserve-done-btn text-left p-3 rounded-xl border transition-colors ${
              r.isCompleted
                ? 'bg-slate-50 border-slate-200 opacity-75'
                : 'bg-white border-slate-200 hover:bg-slate-50 active:bg-slate-100'
            }" data-id="${escapeHTML(r.id)}">
              <div class="flex items-center justify-between gap-1">
                <span class="text-sm font-bold text-slate-900 truncate">${escapeHTML(shortName)}</span>
                <span class="text-xs font-bold shrink-0 ${r.isCompleted ? 'text-emerald-700' : 'text-slate-500'}">
                  ${r.isCompleted ? '済' : '確保'}
                </span>
              </div>
              <div class="num text-sm font-bold mt-1 ${r.isCompleted ? 'text-slate-400 line-through' : 'text-slate-900'}">
                ${r.isCompleted ? formatCurrency(r.actualSpent) : `残 ${formatCurrency(r.remainingReserve)}`}
              </div>
              <div class="mt-1.5 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div class="h-full ${r.isCompleted ? 'bg-emerald-600' : 'bg-amber-500'} rounded-full" style="width: ${fillPct}%"></div>
              </div>
            </button>`;
        })
        .join('')
    : `<div class="col-span-2 py-3 text-sm text-slate-500 text-center">設定から確保枠を登録できます</div>`;

  const calendarListHTML = calendar.activeEvents.length
    ? calendar.activeEvents
        .slice(0, 6)
        .map((ev) => {
          const inCycle = ev.parsedDate <= cycle.endDate;
          return `
            <div class="py-2.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="text-xs text-slate-500">${ev.date.slice(5)} ${inCycle ? '今サイクル' : '次サイクル'}</div>
                <div class="text-sm font-bold text-slate-900 truncate">${escapeHTML(ev.title)}</div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" class="edit-cal-amount-btn num text-sm font-bold px-2.5 py-1 rounded-lg border ${
                  ev.included ? 'text-slate-900 bg-slate-50 border-slate-300' : 'text-slate-400 line-through bg-white border-slate-200'
                }" data-id="${escapeHTML(ev.id)}">
                  ${formatCurrency(ev.estimatedAmount)}
                </button>
                <button type="button" class="toggle-cal-include-btn p-1.5 rounded-lg border ${
                  ev.included ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-slate-400 bg-slate-50 border-slate-200'
                }" data-id="${escapeHTML(ev.id)}" aria-label="控除対象切替">
                  <i data-lucide="${ev.included ? 'eye' : 'eye-off'}" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
            </div>`;
        })
        .join('')
    : `<div class="py-3 text-sm text-slate-500 text-center">直近30日の出費予定はありません</div>`;

  return `
    ${
      pendingReviewCount > 0
        ? `<button type="button" id="open-visa-review-btn" class="w-full bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left">
            <span class="text-sm font-bold text-amber-950 truncate">VISA自動取得の確認待ち ${pendingReviewCount}件</span>
            <span class="text-xs font-bold text-amber-800 shrink-0 flex items-center">確認 <i data-lucide="chevron-right" class="w-4 h-4"></i></span>
          </button>`
        : ''
    }

    <!-- Card 1: Safe-to-Spend Hero with Naturally Embedded Animated "もっち" -->
    <section class="rounded-3xl p-4 text-white shadow-md ${heroClass}" aria-label="あと使える金額">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium text-white/80">
          ${formatDate(cycle.startDate).slice(5)}〜${formatDate(cycle.endDate).slice(5)}（残り${daysInfo.daysLeft}日）
        </span>
        <button type="button" id="open-budget-mode-sheet-btn" class="text-xs font-bold bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-full border border-white/25 transition-colors flex items-center gap-1">
          <span>${modeLabel}</span>
          <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <!-- Main Balance + Daily Allowance + Embedded Animated Mascot -->
      <div class="mt-2.5 flex items-center justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="text-xs font-medium text-white/80">実質あと使える金額</div>
          <div class="num text-3xl font-bold tracking-tight mt-0.5 ${trueRemaining < 0 ? 'text-red-200' : 'text-white'}">
            ${formatCurrency(trueRemaining)}
          </div>
          <div class="mt-2 inline-flex items-baseline gap-1.5 bg-black/20 px-3 py-1.5 rounded-xl border border-white/10">
            <span class="text-xs text-white/80">1日目安</span>
            <span class="num text-xl font-bold text-white">${formatCurrency(dailyAllowance)}</span>
          </div>
        </div>
        <button type="button" id="jump-to-ai-btn" class="shrink-0 flex flex-col items-center group focus:outline-none" aria-label="もっちに相談する">
          ${renderMascotSVG(mascotMood, 'w-20 h-24')}
        </button>
      </div>

      <!-- Compact Mascot Speech Bar inside Hero -->
      <button type="button" class="jump-ai-inline mt-1.5 w-full bg-black/20 hover:bg-black/30 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors">
        <span class="text-xs font-medium text-white/95 truncate">${escapeHTML(mascotShortLine)}</span>
        <span class="text-xs font-bold text-emerald-200 shrink-0">相談</span>
      </button>

      <!-- Slim Progress Bar & 3-Column Breakdown -->
      <div class="mt-2.5 bg-black/25 rounded-full h-1.5 overflow-hidden">
        <div class="h-full bg-white rounded-full transition-all duration-500" style="width: ${pct}%;"></div>
      </div>

      <div class="mt-2.5 pt-2.5 border-t border-white/15 grid grid-cols-3 gap-2 text-left">
        <div>
          <div class="text-xs text-white/75">基準枠</div>
          <div class="num text-sm font-bold text-white">${formatCurrency(effectiveBudget)}</div>
        </div>
        <div>
          <div class="text-xs text-white/75">変動費済</div>
          <div class="num text-sm font-bold text-white">-${formatCurrency(variableExpense)}</div>
        </div>
        <div>
          <div class="text-xs text-white/75">確保・予定</div>
          <div class="num text-sm font-bold text-white">-${formatCurrency(reservedAndCalendar)}</div>
        </div>
      </div>
    </section>

    <!-- Card 2: Monthly Unfixed-Date Reserves (Compact 2x2 Grid — No Scroll!) -->
    <section class="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm" aria-label="毎月の確保枠">
      <header class="flex items-center justify-between gap-2 mb-2.5">
        <h2 class="text-sm font-bold text-slate-900">毎月の確保枠（タップで済切替）</h2>
        <span class="num text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full">
          残 ${formatCurrency(reserves.totalRemaining)}
        </span>
      </header>
      <div class="grid grid-cols-2 gap-2">${reservesGridHTML}</div>
    </section>

    <!-- Card 3: Compact Defense & Calendar Strip -->
    <section class="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden" aria-label="防衛と予定">
      <div class="p-3.5 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="text-sm font-bold text-slate-900">翌月クレカ見込</span>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full border ${shieldBadgeStyle}">${escapeHTML(defense.shieldLabel)}</span>
          </div>
          <div class="num text-sm font-bold text-slate-800 mt-1">
            ${formatCurrency(defense.cardSpentTotal)} <span class="text-xs font-normal text-slate-500">/ 残業0上限 ${formatCurrency(defense.zeroOvertimeHardCeiling)}</span>
          </div>
        </div>
        <button type="button" id="open-salary-modal-btn" class="shrink-0 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3 py-2 rounded-lg">
          給料記録
        </button>
      </div>

      <details class="group p-3.5">
        <summary class="flex items-center justify-between cursor-pointer">
          <div class="flex items-center gap-2">
            <span class="text-sm font-bold text-slate-900">カレンダー予定出費</span>
            <span class="text-xs text-slate-500">（${calendar.activeEvents.length}件）</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="num text-sm font-bold text-slate-900">${formatCurrency(calendar.inCycleTotal)}</span>
            <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180"></i>
          </div>
        </summary>
        <div class="mt-2.5 pt-2.5 border-t border-slate-100">
          ${calendarListHTML}
          <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
            <span>見送り累計：<strong class="num text-emerald-700">${formatCurrency(savedResistedTotal)}</strong></span>
            <button type="button" id="quick-sync-gas-btn" class="font-bold text-slate-700 underline">今すぐ同期</button>
          </div>
        </div>
      </details>
    </section>
  `;
};
