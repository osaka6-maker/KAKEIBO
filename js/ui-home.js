import {
  computeCycleCalendarData,
  escapeHTML,
  formatCurrency,
  formatDate,
  formatDateJapanese,
  getCategoryStyle,
  parseLocalDate
} from './cycle.js';
import { renderMascotSVG } from './mascot.js';

const PHOTO_TAGS = [
  '残業前のコンビニ',
  'スーパーのついで買い',
  'カフェ・飲料',
  '自分へのご褒美',
  '外食・ランチ',
  '日用品・必要品'
];

const formatMiniYen = (amount) => {
  const n = Math.round(Number(amount) || 0);
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, '')}万`;
  return `¥${n.toLocaleString('ja-JP')}`;
};

export const renderHomeHTML = ({
  summary,
  pendingReviewCount = 0,
  aiState,
  gasConfigured,
  calendarEvents = [],
  getCategoryName
}) => {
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
    useReserves,
    reserves,
    calendar,
    smallTreats,
    defense,
    savedResistedTotal,
    cycleExpenses
  } = summary;

  const {
    question,
    photoTag,
    estimatedPrice,
    imagePreviewUrl,
    imageBase64,
    isRecording,
    isLoading,
    ttsEnabled,
    result,
    errorMsg
  } = aiState;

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

  // Compute 7-day pace & streak
  const calData = computeCycleCalendarData({
    cycle,
    cycleExpenses,
    calendarEvents,
    todayInput: new Date()
  });
  const elapsedDays = calData.days.filter((d) => !d.isFuture);
  const last7Days = elapsedDays.slice(-7);
  const wdays = ['日', '月', '火', '水', '木', '金', '土'];

  // Dynamic Mocchi mood & live situational speech bubble (zero tutorial clutter!)
  let mascotMood = status === 'danger' ? 'strict' : status === 'warn' ? 'thinking' : 'normal';
  let mocchiLine = '';
  if (isLoading) {
    mascotMood = 'thinking';
    mocchiLine = '予算と予定を見て考えてるよ…';
  } else if (isRecording) {
    mascotMood = 'thinking';
    mocchiLine = 'ちゃんと聞いてるよ！話し終わったら止めてね';
  } else if (result) {
    mascotMood = result.verdict === 'OK' ? 'happy' : 'strict';
    mocchiLine = result.headline;
  } else if (trueRemaining < 0) {
    mocchiLine = '予算オーバー中…今日はお財布しまおう';
  } else if (calData.currentStreak >= 3) {
    mascotMood = 'happy';
    mocchiLine = `${calData.currentStreak}日連続ゼロ円！その調子だよ`;
  } else if (status === 'danger') {
    const nextEv = calendar.inCycleEvents?.[0];
    mocchiLine = nextEv
      ? `${nextEv.date.slice(5).replace('-', '/')}に${nextEv.title}があるよ。コンビニ我慢！`
      : `1日${formatCurrency(Math.max(0, dailyAllowance))}ペース。コンビニ気をつけて`;
  } else if (smallTreats.last7DaysCount >= 2) {
    mocchiLine = `今週おやつ系が${smallTreats.last7DaysCount}回。ちょっと一息いれよ`;
  } else if (calendar.inCycleEvents?.length > 0) {
    const nextEv = calendar.inCycleEvents[0];
    mocchiLine = `${nextEv.date.slice(5).replace('-', '/')}の${nextEv.title}に向けて温存しよ`;
  } else {
    mocchiLine = 'いいペースだよ。このまま1万円うかせよ';
  }

  const shieldBadgeStyle = {
    safe: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    warn: 'bg-amber-50 text-amber-800 border-amber-200',
    danger: 'bg-red-50 text-red-700 border-red-200',
    unconfigured: 'bg-slate-100 text-slate-600 border-slate-200'
  }[defense.shieldStatus] || 'bg-slate-100 text-slate-600 border-slate-200';

  const calendarListHTML = calendar.activeEvents.length
    ? calendar.activeEvents
        .slice(0, 6)
        .map((ev) => {
          return `
            <div class="py-2.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2.5">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-medium text-slate-500">${escapeHTML(formatDateJapanese(ev.date))}</div>
                <div class="text-sm font-bold text-slate-900 truncate mt-0.5">${escapeHTML(ev.title)}</div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" class="edit-cal-amount-btn h-9 num text-sm font-bold px-3 rounded-xl border flex items-center gap-1.5 transition-colors ${
                  ev.included
                    ? 'text-slate-900 bg-slate-50 border-slate-200 hover:bg-slate-100'
                    : 'text-slate-400 line-through bg-white border-slate-200'
                }" data-id="${escapeHTML(ev.id)}">
                  <span>${formatCurrency(ev.estimatedAmount)}</span>
                  <i data-lucide="pencil" class="w-3.5 h-3.5 pointer-events-none text-slate-400"></i>
                </button>
                <button type="button" class="toggle-cal-include-btn w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
                  ev.included
                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                    : 'text-slate-400 bg-slate-50 border-slate-200 hover:bg-slate-100'
                }" data-id="${escapeHTML(ev.id)}" aria-label="控除対象切替">
                  <i data-lucide="${ev.included ? 'eye' : 'eye-off'}" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
            </div>`;
        })
        .join('')
    : `<div class="py-3 text-sm text-slate-500 text-center">直近30日の出費予定はありません</div>`;

  // Mocchi inline result card
  let mocchiResultHTML = '';
  if (result) {
    const verdictStyles = {
      STOP: { border: 'border-amber-300 bg-amber-50/40', badge: 'bg-red-600 text-white', label: 'やめておこう' },
      CAUTION: { border: 'border-amber-200 bg-amber-50/30', badge: 'bg-amber-600 text-white', label: 'ちょっと待って' },
      OK: { border: 'border-emerald-200 bg-emerald-50/40', badge: 'bg-[#0b6e4f] text-white', label: '今回なら大丈夫' }
    };
    const st = verdictStyles[result.verdict] || verdictStyles.CAUTION;
    const priceForAction = Number(result.estimatedPrice) || Number(estimatedPrice) || 400;

    mocchiResultHTML = `
      <article class="bg-white rounded-2xl p-4 border-2 ${st.border} shadow-sm space-y-3" aria-label="もっちの判定">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${st.badge}">${st.label}</span>
            <span class="num text-xs font-bold text-slate-500 shrink-0">${formatCurrency(priceForAction)}</span>
          </div>
          <button type="button" id="ai-close-result-btn" class="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-800" aria-label="閉じる">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <p class="text-sm font-bold text-slate-900 leading-snug">${escapeHTML(result.headline)}</p>
        <ul class="space-y-1.5 text-sm text-slate-700 leading-relaxed">
          ${(result.reasons || [])
            .map(
              (r) =>
                `<li class="flex items-start gap-2"><span class="w-1.5 h-1.5 rounded-full bg-slate-400 mt-2 shrink-0"></span><span>${escapeHTML(r)}</span></li>`
            )
            .join('')}
        </ul>
        ${
          result.alternative
            ? `<div class="bg-slate-50 rounded-xl p-2.5 text-xs text-slate-700 border border-slate-200">${escapeHTML(result.alternative)}</div>`
            : ''
        }
        <div class="grid grid-cols-2 gap-2 pt-0.5">
          <button type="button" id="ai-resist-btn" class="bg-[#0b6e4f] hover:bg-[#07503a] text-white font-bold py-2.5 px-3 rounded-xl text-sm shadow-sm" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '購入見送り')}">
            やめる (+${formatCurrency(priceForAction)})
          </button>
          <button type="button" id="ai-buy-anyway-btn" class="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-bold py-2.5 px-3 rounded-xl text-sm" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '小さな贅沢')}">
            やっぱり買う
          </button>
        </div>
      </article>
    `;
  }

  const miniWeekHTML = last7Days
    .map(
      (d) => `
      <button type="button" class="nav-btn flex flex-col items-center justify-between py-2 px-0.5 rounded-xl border transition-colors ${
        d.isNoSpend ? 'bg-emerald-50/80 border-emerald-200/90' : 'bg-slate-50/90 border-slate-200/70'
      }" data-tab="calendar">
        <span class="text-xs leading-none ${d.dow === 0 ? 'text-red-500' : d.dow === 6 ? 'text-blue-600' : 'text-slate-400'}">${wdays[d.dow]}</span>
        <span class="num text-xs font-bold text-slate-700 mt-0.5 leading-none">${d.day}</span>
        <div class="mt-1.5 h-5 flex items-center justify-center">
          ${
            d.isNoSpend
              ? `<svg viewBox="0 0 24 24" class="w-4 h-4"><circle cx="12" cy="12" r="10" fill="#0b6e4f"/><path d="M7.5 12.4 L10.5 15.2 L16.8 9" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
              : `<span class="num text-xs font-bold text-slate-800 tracking-tighter">${formatMiniYen(d.variableTotal)}</span>`
          }
        </div>
      </button>`
    )
    .join('');

  const cleanTitle = (str) =>
    String(str || '').replace(/\s*\(VISA自動\)\s*/g, '').replace(/／ＮＦＣ$/g, '').trim();

  const recentItems = [...cycleExpenses]
    .filter((e) => !e.is_deleted && e.type !== 'fixed')
    .sort((a, b) => parseLocalDate(b.date) - parseLocalDate(a.date))
    .slice(0, 5);

  const recentListHTML = recentItems.length
    ? recentItems
        .map((exp) => {
          const isIncome = exp.type === 'income';
          const catName = getCategoryName ? getCategoryName(exp.categoryId) : '未分類';
          const style = getCategoryStyle(exp.categoryId, catName, exp.type);
          const label = cleanTitle(exp.memo || exp.merchant) || catName;
          const catBadgeHTML = style.isUnassigned
            ? `<span class="text-xs text-slate-400">${escapeHTML(catName)}</span>`
            : `<span class="inline-block text-xs font-bold px-2 py-0.5 rounded-md border ${style.pill}">${escapeHTML(catName)}</span>`;
          return `
            <button type="button" class="edit-exp-btn w-full text-left px-3.5 py-2.5 hover:bg-slate-50 active:bg-slate-100 flex items-center justify-between gap-2.5" style="border-left: 4px solid ${style.bar}" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}">
              <div class="min-w-0 flex-1">
                <div class="text-sm font-bold text-slate-900 truncate">${escapeHTML(label)}</div>
                <div class="mt-0.5 flex items-center gap-1.5">
                  <span class="num text-xs text-slate-400">${escapeHTML((exp.date || '').slice(5).replace('-', '/'))}</span>
                  ${catBadgeHTML}
                </div>
              </div>
              <span class="num text-sm font-bold shrink-0 ${isIncome ? 'text-blue-700' : 'text-slate-900'}">
                ${isIncome ? '+' : '-'}${formatCurrency(exp.amount)}
              </span>
            </button>`;
        })
        .join('')
    : `<div class="p-5 text-center text-sm text-slate-500">今期間の明細はまだありません</div>`;

  return `
    ${
      pendingReviewCount > 0
        ? `<button type="button" id="open-visa-review-btn" class="w-full bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left shadow-sm">
            <span class="text-sm font-bold text-amber-950 truncate">VISA自動取得の確認待ち ${pendingReviewCount}件</span>
            <span class="text-xs font-bold text-amber-800 shrink-0 flex items-center">確認 <i data-lucide="chevron-right" class="w-4 h-4"></i></span>
          </button>`
        : ''
    }

    <!-- Card 1: Safe-to-Spend Hero with Animated "もっち" & Live Speech Bubble -->
    <section class="rounded-3xl p-4 text-white shadow-md ${heroClass}" aria-label="あと使える金額">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium text-white/80">
          ${formatDate(cycle.startDate).slice(5).replace('-', '/')}〜${formatDate(cycle.endDate).slice(5).replace('-', '/')}（残り${daysInfo.daysLeft}日）
        </span>
        <button type="button" id="open-budget-mode-sheet-btn" class="text-xs font-bold bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-full border border-white/20 transition-colors flex items-center gap-1">
          <span>${modeLabel}</span>
          <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <div class="mt-2.5">
        <div class="text-xs font-medium text-white/80">実質あと使える金額</div>
        <div class="flex items-baseline justify-between gap-2 mt-0.5">
          <div class="num text-3xl font-bold tracking-tight ${trueRemaining < 0 ? 'text-red-200' : 'text-white'}">
            ${formatCurrency(trueRemaining)}
          </div>
          <div class="inline-flex items-baseline gap-1 bg-black/20 px-2.5 py-1 rounded-xl border border-white/10 shrink-0">
            <span class="text-xs text-white/80">1日目安</span>
            <span class="num text-base font-bold text-white">${formatCurrency(dailyAllowance)}</span>
          </div>
        </div>
      </div>

      <!-- Mocchi + Crisp White Speech Bubble -->
      <div class="mt-3 flex items-center gap-2.5">
        <div class="mocchi-bubble flex-1 min-w-0 bg-white/95 text-slate-900 rounded-2xl px-3.5 py-2.5 shadow-sm">
          <p class="text-xs font-bold leading-snug text-slate-800">${escapeHTML(mocchiLine)}</p>
        </div>
        <div class="shrink-0">
          ${renderMascotSVG(mascotMood, 'w-16 h-18')}
        </div>
      </div>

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
          <div class="text-xs text-white/75">${useReserves ? '確保・予定' : '予定出費'}</div>
          <div class="num text-sm font-bold text-white">-${formatCurrency(reservedAndCalendar)}</div>
        </div>
      </div>
    </section>

    <!-- Card 2: Direct Mocchi Consultation Strip (Refined Icon Badges & Pill Toggle) -->
    <section class="bg-white rounded-2xl p-3.5 border border-slate-200/90 shadow-sm space-y-3" aria-label="もっちに相談">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-slate-600">もっちに相談</span>
        <div class="flex items-center gap-2">
          ${savedResistedTotal > 0 ? `<span class="text-xs text-emerald-700 font-bold num">見送り +${formatCurrency(savedResistedTotal)}</span>` : ''}
          <button type="button" id="ai-tts-toggle-btn" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${
            ttsEnabled
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-slate-50 text-slate-500 border-slate-200'
          }">
            <i data-lucide="${ttsEnabled ? 'volume-2' : 'volume-x'}" class="w-3.5 h-3.5"></i>
            <span>${ttsEnabled ? '音声ON' : '音声OFF'}</span>
          </button>
        </div>
      </div>

      ${
        !gasConfigured
          ? `<div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-2.5 text-xs">
              設定にGAS URLを登録すると、写真とカレンダー連動の判定が使えます。
            </div>`
          : ''
      }

      <div class="grid grid-cols-2 gap-2.5">
        <label class="cursor-pointer bg-slate-50 hover:bg-slate-100 active:scale-[0.98] border border-slate-200 rounded-2xl p-2.5 flex items-center gap-2.5 transition-all ${isLoading ? 'opacity-50 pointer-events-none' : ''}">
          <span class="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 shrink-0 shadow-xs">
            <i data-lucide="camera" class="w-4 h-4"></i>
          </span>
          <span class="text-sm font-bold text-slate-900">${imagePreviewUrl ? '撮り直す' : '写真で見せる'}</span>
          <input type="file" id="ai-camera-input" accept="image/*" capture="environment" class="hidden" ${isLoading ? 'disabled' : ''}>
        </label>
        <button type="button" id="ai-voice-btn" ${isLoading ? 'disabled' : ''} class="${
          isRecording
            ? 'bg-red-600 text-white mic-recording border-red-600'
            : 'bg-emerald-50/90 hover:bg-emerald-100 text-emerald-950 border-emerald-200'
        } active:scale-[0.98] disabled:opacity-50 border rounded-2xl p-2.5 flex items-center gap-2.5 transition-all">
          <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            isRecording ? 'bg-white/20 text-white' : 'bg-[#0b6e4f] text-white'
          }">
            <i data-lucide="${isRecording ? 'square' : 'mic'}" class="w-4 h-4"></i>
          </span>
          <span class="text-sm font-bold">${isRecording ? '停止して相談' : '声で話す'}</span>
        </button>
      </div>

      ${
        imagePreviewUrl
          ? `<div class="space-y-2">
              <div class="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                <img src="${imagePreviewUrl}" alt="撮影した商品" class="w-full max-h-36 object-contain mx-auto">
                <button type="button" id="ai-clear-image-btn" class="absolute top-2 right-2 bg-slate-900/75 text-white p-1.5 rounded-full" aria-label="写真を削除">
                  <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
              <div class="flex flex-wrap gap-1.5">
                ${PHOTO_TAGS.map(
                  (tag) => `
                  <button type="button" ${isLoading ? 'disabled' : ''} class="ai-photo-tag-btn px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors disabled:opacity-50 ${
                    photoTag === tag
                      ? 'bg-[#0b6e4f] text-white border-[#0b6e4f]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }" data-tag="${escapeHTML(tag)}">${escapeHTML(tag)}</button>`
                ).join('')}
              </div>
            </div>`
          : ''
      }

      ${
        isRecording || question
          ? `<div class="rounded-xl bg-slate-50 border ${isRecording ? 'border-red-300' : 'border-slate-200'} p-3">
              <div class="flex items-center justify-between gap-2 mb-1">
                <span class="text-xs font-bold flex items-center gap-1.5 ${isRecording ? 'text-red-600' : 'text-slate-500'}">
                  ${isRecording ? '<span class="w-2 h-2 rounded-full bg-red-600 animate-pulse inline-block"></span>聞き取り中（終わったら停止）' : '話した内容'}
                </span>
                ${!isRecording && !isLoading ? `<button type="button" id="ai-clear-text-btn" class="text-xs text-slate-400 hover:text-slate-600">クリア</button>` : ''}
              </div>
              <p id="ai-transcript-text" class="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">${escapeHTML(question || 'そのまま話しかけてください…')}</p>
            </div>`
          : ''
      }

      ${
        isLoading
          ? `<div class="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-bold">
              <i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i>
              <span>もっちが確認中...</span>
            </div>`
          : ''
      }

      ${
        errorMsg
          ? `<div class="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3 space-y-2 leading-relaxed">
              <div>${escapeHTML(errorMsg)}</div>
              ${
                question || imageBase64
                  ? `<button type="button" id="ai-retry-btn" class="text-xs font-bold text-red-800 bg-white border border-red-300 px-3 py-1.5 rounded-lg hover:bg-red-50">もう一度送る</button>`
                  : ''
              }
            </div>`
          : ''
      }
    </section>

    ${mocchiResultHTML}

    <!-- Card 3: 7-Day No-Spend Streak Strip -->
    ${
      last7Days.length > 0
        ? `<section class="bg-white rounded-2xl p-3.5 border border-slate-200/90 shadow-sm space-y-2.5" aria-label="直近7日の支出ペース">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="text-sm font-bold text-slate-900">直近7日のペース</span>
                <span class="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 num">
                  ${calData.currentStreak > 0 ? `${calData.currentStreak}日連続 支出ゼロ` : `支出ゼロ ${calData.noSpendCount}日`}
                </span>
              </div>
              <button type="button" class="nav-btn text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center" data-tab="calendar">
                カレンダー <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            <div class="grid grid-cols-7 gap-1">${miniWeekHTML}</div>
          </section>`
        : ''
    }

    <!-- Card 4: Defense & Calendar Upcoming -->
    <section class="bg-white rounded-2xl border border-slate-200/90 shadow-sm divide-y divide-slate-100 overflow-hidden" aria-label="防衛と予定">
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
        <button type="button" id="open-salary-modal-btn" class="shrink-0 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl">
          給料記録
        </button>
      </div>

      <details class="group p-3.5" ${calendar.activeEvents.length > 0 ? 'open' : ''}>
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
        <div class="mt-2 pt-2 border-t border-slate-100">
          ${calendarListHTML}
          <div class="mt-2.5 flex items-center justify-between text-xs text-slate-400">
            <span>金額タップで見込額を変更</span>
            <button type="button" id="quick-sync-gas-btn" class="font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>同期</span>
            </button>
          </div>
        </div>
      </details>
    </section>

    <!-- Card 5: Recent Transactions Preview (Color-Coded!) -->
    <section class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden" aria-label="最近の明細">
      <div class="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
        <span class="text-sm font-bold text-slate-900">最近の明細</span>
        <button type="button" class="nav-btn text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center" data-tab="history">
          すべて見る <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
        </button>
      </div>
      <div class="divide-y divide-slate-100">${recentListHTML}</div>
    </section>
  `;
};
