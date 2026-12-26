import { escapeHTML, formatCurrency, formatDate } from './cycle.js';
import { MONTHLY_REDUCTION_GOAL } from './config.js';

export const renderHomeHTML = ({
  appData,
  summary,
  currentTransactionType,
  selectedVariableCategoryId,
  quickSmallTreatFlag,
  quickPaymentMethod
}) => {
  const {
    cycle,
    daysInfo,
    budgetMode,
    effectiveBudget,
    variableExpense,
    fixedExpense,
    totalIncome,
    trueRemaining,
    dailyAllowance,
    ratio,
    status,
    statusMessage,
    historical,
    reserves,
    calendar,
    smallTreats,
    defense,
    savedResistedTotal
  } = summary;

  const heroClass =
    status === 'danger' ? 'cockpit-hero-danger' : status === 'warn' ? 'cockpit-hero-warn' : 'cockpit-hero';
  const pct = Math.max(0, Math.min(100, ratio * 100));
  const resistancePct = Math.min(100, Math.round((savedResistedTotal / MONTHLY_REDUCTION_GOAL) * 100));

  const modeLabel =
    budgetMode === 'base_salary'
      ? '💪 基本給オンリー'
      : budgetMode === 'goal'
        ? '🎯 -1万円目標'
        : '📊 設定予算';

  const shieldColorMap = {
    safe: {
      card: 'bg-emerald-50/70 border-emerald-200',
      badge: 'bg-emerald-600 text-white',
      bar: 'bg-emerald-500'
    },
    warn: {
      card: 'bg-amber-50/80 border-amber-200',
      badge: 'bg-amber-500 text-white',
      bar: 'bg-amber-500'
    },
    danger: {
      card: 'bg-rose-50/90 border-rose-200',
      badge: 'bg-rose-600 text-white',
      bar: 'bg-rose-600'
    },
    unconfigured: {
      card: 'bg-slate-50 border-slate-200',
      badge: 'bg-slate-600 text-white',
      bar: 'bg-slate-400'
    }
  };
  const sc = shieldColorMap[defense.shieldStatus] || shieldColorMap.safe;
  const shieldBarPct = Math.min(100, Math.max(0, defense.usagePctOfHardCeiling));

  const displayCategories = appData.categories.filter(
    (c) => c.type === (currentTransactionType === 'expense' ? 'variable' : 'income')
  );

  const chipsHTML = displayCategories
    .map((c) => {
      const isSelected = String(selectedVariableCategoryId) === String(c.id);
      const classes = isSelected
        ? currentTransactionType === 'expense'
          ? 'bg-slate-800 text-white shadow-md'
          : 'bg-blue-600 text-white shadow-md'
        : 'bg-gray-100 text-gray-600 hover:bg-gray-200';
      return `<button type="button" class="chip-btn px-3.5 py-2 rounded-full text-xs font-bold transition-colors ${classes}" data-id="${c.id}">${escapeHTML(c.name)}</button>`;
    })
    .join('');

  const reservesRowsHTML = reserves.items.length
    ? reserves.items
        .map((r) => {
          const fillPct = r.budget > 0 ? Math.min(100, Math.round((r.actualSpent / r.budget) * 100)) : 0;
          const badge = r.isCompleted
            ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">今月済</span>`
            : `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">残 ${formatCurrency(r.remainingReserve)} 確保</span>`;

          return `
            <div class="p-2.5 rounded-xl border ${r.isCompleted ? 'bg-gray-50 border-gray-100 opacity-75' : 'bg-white border-amber-100'} flex items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                  <i data-lucide="${escapeHTML(r.icon || 'bookmark')}" class="w-3.5 h-3.5 ${r.isCompleted ? 'text-emerald-600' : 'text-amber-600'} shrink-0"></i>
                  <span class="text-xs font-bold text-gray-800 truncate">${escapeHTML(r.name)}</span>
                  ${badge}
                </div>
                <div class="mt-1.5 flex items-center gap-2">
                  <div class="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div class="h-full ${r.isCompleted ? 'bg-emerald-500' : 'bg-amber-400'} rounded-full" style="width: ${fillPct}%"></div>
                  </div>
                  <span class="text-[10px] text-gray-500 whitespace-nowrap">${formatCurrency(r.actualSpent)} / ${formatCurrency(r.budget)}</span>
                </div>
              </div>
              <button type="button" class="toggle-reserve-done-btn shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                r.manualCompleted
                  ? 'bg-emerald-500 text-white border-emerald-500'
                  : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-emerald-50 hover:text-emerald-700'
              }" data-id="${escapeHTML(r.id)}">
                ${r.manualCompleted ? '完了✓' : '済にする'}
              </button>
            </div>
          `;
        })
        .join('')
    : `<div class="text-xs text-gray-400 py-2 text-center">設定タブから確保枠を登録できます</div>`;

  const calendarRowsHTML = calendar.activeEvents.length
    ? calendar.activeEvents
        .slice(0, 4)
        .map((ev) => {
          const inCycle = ev.parsedDate <= cycle.endDate;
          return `
            <div class="flex items-center justify-between py-2 border-b border-gray-100 last:border-0 gap-2">
              <div class="min-w-0 flex-1 flex items-center gap-1.5">
                <span class="text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${inCycle ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-500'}">${ev.date.slice(5)}</span>
                <span class="text-xs font-bold text-gray-800 truncate">${escapeHTML(ev.title)}</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" class="edit-cal-amount-btn text-xs font-bold ${ev.included ? 'text-indigo-700 bg-indigo-50' : 'text-gray-400 line-through bg-gray-50'} px-2 py-1 rounded-lg border border-indigo-100" data-id="${escapeHTML(ev.id)}">
                  ${formatCurrency(ev.estimatedAmount)}
                </button>
                <button type="button" class="toggle-cal-include-btn p-1 rounded-lg ${ev.included ? 'text-indigo-600 bg-indigo-50' : 'text-gray-300 bg-gray-100'}" data-id="${escapeHTML(ev.id)}">
                  <i data-lucide="${ev.included ? 'eye' : 'eye-off'}" class="w-3.5 h-3.5 pointer-events-none"></i>
                </button>
              </div>
            </div>
          `;
        })
        .join('')
    : `<div class="text-xs text-gray-400 py-2 text-center">直近の出費予定イベントなし（Googleカレンダー自動連携）</div>`;

  return `
    <!-- 1. Hero Cockpit: "あとどれだけ残っているか / 1日何円使えるか" -->
    <section class="rounded-3xl p-5 text-white shadow-lg ${heroClass} relative overflow-hidden" aria-label="実質残り予算コックピット">
      <div class="flex items-center justify-between gap-2 mb-3">
        <div>
          <div class="text-[11px] font-semibold text-white/80 tracking-wide">
            ${cycle.label}（${formatDate(cycle.startDate).slice(5)}〜${formatDate(cycle.endDate).slice(5)}）
          </div>
          <div class="text-xs font-bold text-white/95 mt-0.5">実質あと自由に使えるお金</div>
        </div>
        <button type="button" id="toggle-budget-mode-btn" class="text-[10px] font-bold bg-white/20 hover:bg-white/30 backdrop-blur px-2.5 py-1.5 rounded-full border border-white/25 transition-colors">
          ${modeLabel} ⇄
        </button>
      </div>

      <div class="grid grid-cols-12 gap-2 items-end my-2">
        <div class="col-span-7">
          <div class="text-3xl font-black tracking-tight leading-none ${trueRemaining < 0 ? 'text-red-200' : 'text-white'}">
            ${formatCurrency(trueRemaining)}
          </div>
          <div class="text-[11px] text-white/80 mt-1.5 font-medium">
            残り <strong class="text-white text-xs">${daysInfo.daysLeft}日</strong>（安全率 ${pct.toFixed(0)}%）
          </div>
        </div>
        <div class="col-span-5 bg-black/20 backdrop-blur-sm rounded-2xl p-2.5 text-right border border-white/15">
          <div class="text-[10px] font-bold text-white/80">1日あたり上限</div>
          <div class="text-xl font-black tracking-tight mt-0.5 ${dailyAllowance < 1000 ? 'text-amber-200' : 'text-emerald-200'}">
            ${formatCurrency(dailyAllowance)}
          </div>
          <div class="text-[10px] text-white/70">/ 日</div>
        </div>
      </div>

      <div class="mt-3 bg-black/25 rounded-full h-2.5 overflow-hidden">
        <div class="h-full bg-white/90 rounded-full transition-all duration-700" style="width: ${pct}%;"></div>
      </div>
      <div class="flex items-start gap-1.5 text-[11px] text-white/90 mt-2.5 font-medium leading-snug">
        <i data-lucide="shield-alert" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>
        <span>${escapeHTML(statusMessage)}</span>
      </div>

      <div class="mt-3.5 pt-3 border-t border-white/15 grid grid-cols-4 gap-1 text-center text-[10px]">
        <div class="bg-white/10 rounded-xl py-1.5 px-1">
          <div class="text-white/70">基準枠</div>
          <div class="font-bold text-white mt-0.5">${formatCurrency(effectiveBudget)}</div>
        </div>
        <div class="bg-white/10 rounded-xl py-1.5 px-1">
          <div class="text-white/70">変動費済</div>
          <div class="font-bold text-white mt-0.5">-${formatCurrency(variableExpense)}</div>
        </div>
        <div class="bg-amber-400/20 rounded-xl py-1.5 px-1 border border-amber-300/20">
          <div class="text-amber-100">確保枠残</div>
          <div class="font-bold text-amber-100 mt-0.5">-${formatCurrency(reserves.totalRemaining)}</div>
        </div>
        <div class="bg-indigo-400/25 rounded-xl py-1.5 px-1 border border-indigo-300/25">
          <div class="text-indigo-100">予定出費</div>
          <div class="font-bold text-indigo-100 mt-0.5">-${formatCurrency(calendar.inCycleTotal)}</div>
        </div>
      </div>
    </section>

    <!-- 2. 脱・残業代見込み買い：基本給オンリー＆クレカ防衛メーター -->
    <section class="rounded-2xl p-3.5 border shadow-sm ${sc.card}" aria-label="基本給オンリー防衛メーター">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 min-w-0">
          <i data-lucide="shield-check" class="w-4 h-4 text-slate-700 shrink-0"></i>
          <h2 class="text-xs font-extrabold text-gray-800 truncate">脱・残業見込み買い防衛</h2>
        </div>
        <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${sc.badge}">${escapeHTML(defense.shieldLabel)}</span>
      </div>
      <div class="mt-2 grid grid-cols-2 gap-2 text-[11px]">
        <div class="bg-white/80 rounded-xl px-2.5 py-2 border border-white">
          <div class="text-[10px] text-gray-500">翌月クレカ引落見込</div>
          <div class="font-black text-gray-900 text-sm">${formatCurrency(defense.cardSpentTotal)}</div>
        </div>
        <div class="bg-white/80 rounded-xl px-2.5 py-2 border border-white">
          <div class="text-[10px] text-gray-500">残業0での変動費上限</div>
          <div class="font-black text-emerald-700 text-sm">${formatCurrency(defense.zeroOvertimeHardCeiling)}</div>
        </div>
      </div>
      <div class="mt-2">
        <div class="flex justify-between text-[10px] font-bold text-gray-600 mb-1">
          <span>基本給防衛ライン消化率</span>
          <span>${defense.usagePctOfHardCeiling}%</span>
        </div>
        <div class="w-full h-2 bg-white/80 rounded-full overflow-hidden">
          <div class="h-full ${sc.bar} rounded-full transition-all duration-500" style="width: ${shieldBarPct}%"></div>
        </div>
      </div>
      <div class="mt-2 flex items-center justify-between gap-2">
        <p class="text-[10px] text-gray-600 leading-snug flex-1">${escapeHTML(defense.shieldMessage)}</p>
        <button type="button" id="open-salary-modal-btn" class="shrink-0 bg-white hover:bg-gray-50 text-slate-800 border border-gray-300 text-[10px] font-extrabold px-2.5 py-1.5 rounded-lg shadow-sm">
          💴 給料記録
        </button>
      </div>
    </section>

    <!-- 3. 1-Tap AI Gatekeeper CTA + Micro-Treat Resistance Gauge -->
    <section class="bg-white rounded-2xl p-3.5 shadow-sm border border-emerald-100" aria-label="衝動買い防止AIショートカット">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-rose-100 text-rose-600">
              <i data-lucide="camera" class="w-3.5 h-3.5"></i>
            </span>
            <h2 class="text-xs font-extrabold text-gray-800">買う前に3秒・辛口AIに聞く</h2>
          </div>
          <p class="text-[11px] text-gray-500 mt-1">
            今月の小さな贅沢: <strong class="text-rose-600">${smallTreats.cycleCount}回 (${formatCurrency(smallTreats.cycleTotal)})</strong>
          </p>
        </div>
        <button type="button" id="jump-to-ai-btn" class="shrink-0 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl shadow-sm flex items-center gap-1.5 transition-colors">
          <i data-lucide="mic" class="w-3.5 h-3.5 text-emerald-400"></i>
          これ買っていい？
        </button>
      </div>
      <div class="mt-3 pt-2.5 border-t border-gray-100">
        <div class="flex justify-between items-center text-[11px] mb-1">
          <span class="font-bold text-emerald-700 flex items-center gap-1">
            <i data-lucide="trophy" class="w-3.5 h-3.5"></i>我慢できた！撃退ゲージ
          </span>
          <span class="font-extrabold text-emerald-700">${formatCurrency(savedResistedTotal)} / ${formatCurrency(MONTHLY_REDUCTION_GOAL)}</span>
        </div>
        <div class="w-full h-2 bg-emerald-50 rounded-full overflow-hidden">
          <div class="h-full bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full transition-all duration-500" style="width: ${resistancePct}%"></div>
        </div>
      </div>
    </section>

    <!-- 4. 毎月必ずあるけど日付未定の確保枠 -->
    <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100" aria-label="毎月あるが日付未定の確保枠">
      <header class="flex items-center justify-between mb-2.5">
        <div class="flex items-center gap-1.5">
          <i data-lucide="piggy-bank" class="w-4 h-4 text-amber-500"></i>
          <h2 class="text-xs font-extrabold text-gray-800">毎月の確保枠（日付未定の必須費）</h2>
        </div>
        <span class="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
          残り引当 ${formatCurrency(reserves.totalRemaining)}
        </span>
      </header>
      <div class="space-y-2">${reservesRowsHTML}</div>
    </section>

    <!-- 5. Googleカレンダー連動「未来の出費レーダー」 -->
    <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100" aria-label="カレンダー予定出費">
      <header class="flex items-center justify-between mb-2">
        <div class="flex items-center gap-1.5">
          <i data-lucide="calendar-clock" class="w-4 h-4 text-indigo-500"></i>
          <h2 class="text-xs font-extrabold text-gray-800">カレンダー予定出費レーダー</h2>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
            今サイクル ${formatCurrency(calendar.inCycleTotal)}
          </span>
          <button type="button" id="quick-sync-gas-btn" class="text-gray-400 hover:text-emerald-600 p-1 rounded-lg" title="Gmail明細＆カレンダーを今すぐ同期">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </header>
      <div>${calendarRowsHTML}</div>
    </section>

    <!-- 6. クイック手入力フォーム -->
    <section class="bg-white rounded-2xl p-4 shadow-sm border border-gray-100" aria-label="記録フォーム">
      <form id="home-expense-form" class="space-y-3">
        <div class="flex items-center justify-between gap-1.5">
          <fieldset class="flex bg-gray-100 rounded-lg p-1 flex-1">
            <button type="button" class="flex-1 py-1.5 text-xs font-bold rounded-md transition-colors transaction-type-btn ${currentTransactionType === 'expense' ? 'bg-white shadow-sm text-gray-800' : 'text-gray-500'}" data-type="expense">支出</button>
            <button type="button" class="flex-1 py-1.5 text-xs font-bold rounded-md transition-colors transaction-type-btn ${currentTransactionType === 'income' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500'}" data-type="income">収入</button>
          </fieldset>
          ${
            currentTransactionType === 'expense'
              ? `<button type="button" id="toggle-quick-payment" class="px-2 py-2 rounded-lg text-[10px] font-bold border ${
                  quickPaymentMethod === 'card'
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-gray-50 text-gray-600 border-gray-200'
                }">${quickPaymentMethod === 'card' ? '💳クレカ' : '💴現金'}</button>
                <button type="button" id="toggle-quick-small-treat" class="px-2 py-2 rounded-lg text-[10px] font-bold border ${
                  quickSmallTreatFlag
                    ? 'bg-rose-500 text-white border-rose-500'
                    : 'bg-rose-50 text-rose-600 border-rose-200'
                }">🍬贅沢</button>`
              : ''
          }
        </div>
        <div class="grid grid-cols-12 gap-2">
          <div class="col-span-5 relative">
            <div class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><span class="text-gray-500 font-bold">¥</span></div>
            <input type="number" id="home-amount" placeholder="金額" inputmode="numeric" class="w-full pl-7 pr-2 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold text-base" required />
          </div>
          <div class="col-span-7">
            <input type="text" id="home-memo" placeholder="店名・メモ（任意）" class="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm" />
          </div>
        </div>
        <input type="hidden" id="home-selected-category" value="${selectedVariableCategoryId || ''}">
        <div class="flex flex-wrap gap-1.5" id="category-chips">${chipsHTML}</div>
        <button type="submit" class="w-full h-11 ${currentTransactionType === 'expense' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'} text-white font-bold rounded-xl shadow-sm transition-colors flex items-center justify-center text-sm">
          <i data-lucide="${currentTransactionType === 'expense' ? 'check-circle' : 'plus-circle'}" class="w-4 h-4 mr-1.5"></i>${currentTransactionType === 'expense' ? '支出を記録する' : '収入を記録する'}
        </button>
        <div class="text-[10px] text-gray-400 text-center">
          ※ 三井住友VISA払いはGmailから自動記帳（固定費計: ${formatCurrency(fixedExpense)}${totalIncome > 0 ? ` / 臨時収入: +${formatCurrency(totalIncome)}` : ''}）
        </div>
      </form>
    </section>
  `;
};
