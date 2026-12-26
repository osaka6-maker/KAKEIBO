import { escapeHTML, formatCurrency, formatDate } from './cycle.js';
import { MONTHLY_REDUCTION_GOAL } from './config.js';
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

  const modeInfo =
    budgetMode === 'base_salary'
      ? {
          label: '基本給オンリー枠',
          desc: `残業ゼロの基本給から固定費と先取り貯蓄を引いた上限（${formatCurrency(effectiveBudget)}）`
        }
      : budgetMode === 'goal'
        ? {
            label: '月平均-1万円目標',
            desc: `過去の有効月平均から1万円引いた削減目標（${formatCurrency(effectiveBudget)}）`
          }
        : {
            label: '設定予算ベース',
            desc: `設定画面で自分で決めた毎月の変動費予算（${formatCurrency(effectiveBudget)}）`
          };

  const mascotMood = status === 'danger' ? 'strict' : status === 'warn' ? 'thinking' : 'normal';
  const mascotLine =
    status === 'danger'
      ? 'ちょっとピンチかも。コンビニに寄る前に僕に相談してね。'
      : smallTreats.cycleCount >= 3
        ? `今月もう小さな贅沢が${smallTreats.cycleCount}回だよ。買う前に見せてね。`
        : '今日もおつかれさま。買うか迷ったら僕に声をかけてね。';

  const shieldBadgeStyle = {
    safe: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    warn: 'bg-amber-50 text-amber-800 border-amber-200',
    danger: 'bg-red-50 text-red-700 border-red-200',
    unconfigured: 'bg-slate-100 text-slate-600 border-slate-200'
  }[defense.shieldStatus] || 'bg-slate-100 text-slate-600 border-slate-200';

  const reservesRowsHTML = reserves.items.length
    ? reserves.items
        .map((r) => {
          const fillPct = r.budget > 0 ? Math.min(100, Math.round((r.actualSpent / r.budget) * 100)) : 0;
          return `
            <div class="py-3.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[15px] font-bold ${r.isCompleted ? 'text-slate-400' : 'text-slate-900'} truncate">${escapeHTML(r.name)}</span>
                  <span class="num text-sm font-bold shrink-0 ${r.isCompleted ? 'text-emerald-700' : 'text-slate-900'}">
                    ${r.isCompleted ? '消化済' : `残 ${formatCurrency(r.remainingReserve)}`}
                  </span>
                </div>
                <div class="mt-2 flex items-center gap-3">
                  <div class="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div class="h-full ${r.isCompleted ? 'bg-emerald-600' : 'bg-amber-500'} rounded-full" style="width: ${fillPct}%"></div>
                  </div>
                  <span class="num text-xs text-slate-500 whitespace-nowrap">${formatCurrency(r.actualSpent)} / ${formatCurrency(r.budget)}</span>
                </div>
              </div>
              <button type="button" class="toggle-reserve-done-btn shrink-0 min-h-[38px] px-3 rounded-lg text-xs font-bold border transition-colors ${
                r.manualCompleted
                  ? 'bg-[#0b6e4f] text-white border-[#0b6e4f]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }" data-id="${escapeHTML(r.id)}">
                ${r.manualCompleted ? '完了' : '済にする'}
              </button>
            </div>`;
        })
        .join('')
    : `<div class="py-4 text-sm text-slate-500 text-center">設定タブから確保枠を登録できます</div>`;

  const calendarListHTML = calendar.activeEvents.length
    ? calendar.activeEvents
        .slice(0, 6)
        .map((ev) => {
          const inCycle = ev.parsedDate <= cycle.endDate;
          return `
            <div class="py-3 border-b border-slate-100 last:border-0 flex items-center justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-medium ${inCycle ? 'text-slate-600' : 'text-slate-400'}">${ev.date.slice(5)} ${inCycle ? '今サイクル' : '次サイクル'}</div>
                <div class="text-[15px] font-bold text-slate-900 truncate mt-0.5">${escapeHTML(ev.title)}</div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button type="button" class="edit-cal-amount-btn num text-sm font-bold px-3 py-1.5 rounded-lg border ${
                  ev.included ? 'text-slate-900 bg-slate-50 border-slate-300' : 'text-slate-400 line-through bg-white border-slate-200'
                }" data-id="${escapeHTML(ev.id)}">
                  ${formatCurrency(ev.estimatedAmount)}
                </button>
                <button type="button" class="toggle-cal-include-btn p-2 rounded-lg border ${
                  ev.included ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-slate-400 bg-slate-50 border-slate-200'
                }" data-id="${escapeHTML(ev.id)}" aria-label="控除対象切替">
                  <i data-lucide="${ev.included ? 'eye' : 'eye-off'}" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
            </div>`;
        })
        .join('')
    : `<div class="py-4 text-sm text-slate-500 text-center">直近30日の出費予定はありません</div>`;

  return `
    ${
      pendingReviewCount > 0
        ? `<button type="button" id="open-visa-review-btn" class="w-full bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-2xl p-4 flex items-center justify-between gap-3 text-left">
            <div class="min-w-0">
              <div class="text-sm font-bold text-amber-950">VISA自動取得の確認待ちが ${pendingReviewCount}件あります</div>
              <div class="text-xs text-amber-800 mt-0.5">タップして分類確認・手入力との重複除外を行う</div>
            </div>
            <i data-lucide="chevron-right" class="w-5 h-5 text-amber-700 shrink-0"></i>
          </button>`
        : ''
    }

    <!-- Card 1: Primary Safe-to-Spend Hero -->
    <section class="rounded-3xl p-5 text-white shadow-md ${heroClass}" aria-label="あと使える金額">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium text-white/85">
          ${cycle.label}（${formatDate(cycle.startDate).slice(5)}〜${formatDate(cycle.endDate).slice(5)}）
        </span>
        <button type="button" id="open-budget-mode-sheet-btn" class="text-xs font-bold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-full border border-white/25 transition-colors flex items-center gap-1">
          <span>${modeInfo.label}</span>
          <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <div class="mt-4">
        <div class="text-sm font-medium text-white/85">実質あと使える金額</div>
        <div class="num text-4xl font-bold tracking-tight mt-1 ${trueRemaining < 0 ? 'text-red-200' : 'text-white'}">
          ${formatCurrency(trueRemaining)}
        </div>
      </div>

      <div class="mt-4 bg-black/20 rounded-2xl p-4 flex items-center justify-between border border-white/10">
        <div>
          <div class="text-xs font-medium text-white/80">1日あたりの使える目安</div>
          <div class="text-xs text-white/70 mt-0.5">今サイクル残り ${daysInfo.daysLeft}日</div>
        </div>
        <div class="num text-2xl font-bold text-white">
          ${formatCurrency(dailyAllowance)}<span class="text-sm font-medium text-white/75 ml-1">/ 日</span>
        </div>
      </div>

      <div class="mt-4 bg-black/25 rounded-full h-2 overflow-hidden">
        <div class="h-full bg-white rounded-full transition-all duration-500" style="width: ${pct}%;"></div>
      </div>
      <p class="text-xs text-white/85 mt-2.5 leading-relaxed">${escapeHTML(modeInfo.desc)}</p>

      <div class="mt-3.5 pt-3.5 border-t border-white/15 grid grid-cols-3 gap-2 text-left">
        <div>
          <div class="text-xs text-white/75">基準枠</div>
          <div class="num text-sm font-bold text-white mt-0.5">${formatCurrency(effectiveBudget)}</div>
        </div>
        <div>
          <div class="text-xs text-white/75">変動費 実績</div>
          <div class="num text-sm font-bold text-white mt-0.5">-${formatCurrency(variableExpense)}</div>
        </div>
        <div>
          <div class="text-xs text-white/75">確保・予定残</div>
          <div class="num text-sm font-bold text-white mt-0.5">-${formatCurrency(reservedAndCalendar)}</div>
        </div>
      </div>
    </section>

    <!-- Mascot "まる" Companion Card -->
    <button type="button" id="jump-to-ai-btn" class="w-full bg-white hover:bg-slate-50 active:bg-slate-100 rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center justify-between gap-3 text-left transition-colors">
      <div class="flex items-center gap-3.5 min-w-0">
        ${renderMascotSVG(mascotMood, 'w-14 h-14')}
        <div class="min-w-0">
          <div class="text-xs font-bold text-emerald-800">見守り役 まるに相談する</div>
          <div class="text-sm font-bold text-slate-900 mt-0.5 leading-snug">${escapeHTML(mascotLine)}</div>
        </div>
      </div>
      <i data-lucide="chevron-right" class="w-5 h-5 text-slate-400 shrink-0"></i>
    </button>

    <!-- Card 2: Monthly Unfixed-Date Reserves -->
    <section class="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm" aria-label="毎月の確保枠">
      <header class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div>
          <h2 class="text-base font-bold text-slate-900">毎月の確保枠</h2>
          <p class="text-xs text-slate-500 mt-0.5">日付未定の必須費を先に確保</p>
        </div>
        <span class="num text-sm font-bold text-slate-800 bg-slate-100 px-3 py-1 rounded-full shrink-0">
          残 ${formatCurrency(reserves.totalRemaining)}
        </span>
      </header>
      <div>${reservesRowsHTML}</div>
    </section>

    <!-- Card 3: Credit Card Defense & Calendar Radar & Saved Gauge -->
    <section class="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden" aria-label="防衛ステータスと予定出費">
      <div class="p-5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-base font-bold text-slate-900">基本給オンリー防衛</h2>
          <span class="text-xs font-bold px-2.5 py-1 rounded-full border ${shieldBadgeStyle}">${escapeHTML(defense.shieldLabel)}</span>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div class="text-xs text-slate-500">翌月クレカ引落見込</div>
            <div class="num text-lg font-bold text-slate-900 mt-1">${formatCurrency(defense.cardSpentTotal)}</div>
          </div>
          <div class="bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div class="text-xs text-slate-500">残業ゼロ変動費上限</div>
            <div class="num text-lg font-bold text-emerald-700 mt-1">${formatCurrency(defense.zeroOvertimeHardCeiling)}</div>
          </div>
        </div>
        <div class="flex items-center justify-between gap-3 pt-1">
          <p class="text-xs text-slate-600 leading-relaxed flex-1">${escapeHTML(defense.shieldMessage)}</p>
          <button type="button" id="open-salary-modal-btn" class="shrink-0 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2 rounded-lg">
            給料を記録
          </button>
        </div>
      </div>

      <details class="group p-5">
        <summary class="flex items-center justify-between cursor-pointer">
          <div>
            <div class="text-base font-bold text-slate-900">カレンダー予定出費</div>
            <div class="text-xs text-slate-500 mt-0.5">直近 ${calendar.activeEvents.length}件の予定を監視中</div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="num text-base font-bold text-slate-900">${formatCurrency(calendar.inCycleTotal)}</span>
            <i data-lucide="chevron-down" class="w-5 h-5 text-slate-400 transition-transform group-open:rotate-180"></i>
          </div>
        </summary>
        <div class="mt-3 pt-3 border-t border-slate-100">
          ${calendarListHTML}
          <button type="button" id="quick-sync-gas-btn" class="mt-3 w-full py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2">
            <i data-lucide="refresh-cw" class="w-4 h-4"></i>
            Gmail明細とカレンダーを同期
          </button>
        </div>
      </details>

      <div class="p-5">
        <div class="flex items-center justify-between text-sm mb-2">
          <span class="font-bold text-slate-900">まるの助言で見送った累計</span>
          <span class="num font-bold text-emerald-700">${formatCurrency(savedResistedTotal)} / ${formatCurrency(MONTHLY_REDUCTION_GOAL)}</span>
        </div>
        <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div class="h-full bg-[#0b6e4f] rounded-full transition-all duration-500" style="width: ${Math.min(100, Math.round((savedResistedTotal / MONTHLY_REDUCTION_GOAL) * 100))}%"></div>
        </div>
      </div>
    </section>
  `;
};
