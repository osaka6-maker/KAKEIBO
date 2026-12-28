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

export const renderMocchiConsultPanelHTML = ({
  aiState,
  gasConfigured,
  savedResistedTotal = 0
}) => {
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
  } = aiState || {};

  let mocchiResultHTML = '';
  if (result) {
    const verdictStyles = {
      STOP: { color: 'text-red-600', dot: 'bg-red-500', label: 'やめておこう' },
      CAUTION: { color: 'text-amber-600', dot: 'bg-amber-500', label: 'ちょっと待って' },
      OK: { color: 'text-[#0A6C3B]', dot: 'bg-[#0A6C3B]', label: '今回なら大丈夫' }
    };
    const st = verdictStyles[result.verdict] || verdictStyles.CAUTION;
    const priceForAction = Number(result.estimatedPrice) || Number(estimatedPrice) || 400;

    mocchiResultHTML = `
      <article class="card-surface p-5 space-y-3.5" aria-label="もっちの判定">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2 h-2 rounded-full ${st.dot} shrink-0"></span>
            <span class="text-sm font-bold ${st.color}">${st.label}</span>
            <span class="num text-xs font-medium text-[#6B7280] ml-1">${formatCurrency(priceForAction)}</span>
          </div>
          <button type="button" id="ai-close-result-btn" class="w-8 h-8 rounded-full hover:bg-[#F7F8FA] flex items-center justify-center text-[#6B7280]" aria-label="閉じる">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <p class="text-[15px] font-bold text-[#111827] leading-snug">${escapeHTML(result.headline)}</p>
        <ul class="space-y-2 text-sm text-[#374151] leading-relaxed">
          ${(result.reasons || [])
            .map(
              (r) =>
                `<li class="flex items-start gap-2.5"><span class="w-1.5 h-1.5 rounded-full bg-[#D1D5DB] mt-2 shrink-0"></span><span>${escapeHTML(r)}</span></li>`
            )
            .join('')}
        </ul>
        ${
          result.alternative
            ? `<div class="bg-[#F7F8FA] rounded-xl p-3 text-xs text-[#4B5563] leading-relaxed">${escapeHTML(result.alternative)}</div>`
            : ''
        }
        <div class="grid grid-cols-2 gap-2.5 pt-1">
          <button type="button" id="ai-resist-btn" class="bg-[#0A6C3B] hover:bg-[#07532D] text-white font-semibold py-3 px-3 rounded-xl text-sm transition-colors" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '購入見送り')}">
            やめる (+${formatCurrency(priceForAction)})
          </button>
          <button type="button" id="ai-buy-anyway-btn" class="bg-[#F7F8FA] hover:bg-[#ECEFF3] text-[#374151] font-semibold py-3 px-3 rounded-xl text-sm transition-colors" data-amount="${priceForAction}" data-item="${escapeHTML(result.itemName || '小さな贅沢')}">
            やっぱり買う
          </button>
        </div>
      </article>
    `;
  }

  return `
    <div class="space-y-3.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium text-[#6B7280]">もっちに相談</span>
        <div class="flex items-center gap-3">
          ${savedResistedTotal > 0 ? `<span class="text-xs text-[#0A6C3B] font-semibold num">見送り +${formatCurrency(savedResistedTotal)}</span>` : ''}
          <button type="button" id="ai-tts-toggle-btn" class="inline-flex items-center gap-1 text-xs font-medium transition-colors ${
            ttsEnabled ? 'text-[#0A6C3B]' : 'text-[#6B7280] hover:text-[#111827]'
          }">
            <i data-lucide="${ttsEnabled ? 'volume-2' : 'volume-x'}" class="w-3.5 h-3.5"></i>
            <span>${ttsEnabled ? '音声ON' : '音声OFF'}</span>
          </button>
        </div>
      </div>

      ${
        !gasConfigured
          ? `<div class="bg-[#FFFBEB] text-amber-900 rounded-xl p-3 text-xs">
              設定にGAS URLを登録すると、写真とカレンダー連動の判定が使えます。
            </div>`
          : ''
      }

      <div class="grid grid-cols-2 gap-3">
        <label class="cursor-pointer bg-[#F3F5F8] hover:bg-[#EAECEF] active:scale-[0.98] rounded-2xl py-3.5 px-3.5 flex items-center justify-center gap-2.5 transition-all ${isLoading ? 'opacity-50 pointer-events-none' : ''}">
          <i data-lucide="camera" class="w-5 h-5 text-[#111827] shrink-0"></i>
          <span class="text-sm font-semibold text-[#111827]">${imagePreviewUrl ? '撮り直す' : '写真で見せる'}</span>
          <input type="file" id="ai-camera-input" accept="image/*" capture="environment" class="hidden" ${isLoading ? 'disabled' : ''}>
        </label>
        <button type="button" id="ai-voice-btn" ${isLoading ? 'disabled' : ''} class="${
          isRecording
            ? 'bg-red-600 text-white mic-recording'
            : 'bg-[#E6F4EC] hover:bg-[#D5ECDF] text-[#0A6C3B]'
        } active:scale-[0.98] disabled:opacity-50 rounded-2xl py-3.5 px-3.5 flex items-center justify-center gap-2.5 transition-all">
          <i data-lucide="${isRecording ? 'square' : 'mic'}" class="w-5 h-5 shrink-0"></i>
          <span class="text-sm font-semibold">${isRecording ? '停止して相談' : '声で話す'}</span>
        </button>
      </div>

      ${
        imagePreviewUrl
          ? `<div class="space-y-3 pt-1">
              <div class="relative rounded-2xl overflow-hidden bg-[#F7F8FA]">
                <img src="${imagePreviewUrl}" alt="撮影した商品" class="w-full max-h-40 object-contain mx-auto">
                <button type="button" id="ai-clear-image-btn" class="absolute top-2.5 right-2.5 bg-[#111827]/70 text-white p-1.5 rounded-full" aria-label="写真を削除">
                  <i data-lucide="x" class="w-4 h-4 pointer-events-none"></i>
                </button>
              </div>
              <div class="flex flex-wrap gap-2">
                ${PHOTO_TAGS.map(
                  (tag) => `
                  <button type="button" ${isLoading ? 'disabled' : ''} class="ai-photo-tag-btn px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 ${
                    photoTag === tag
                      ? 'bg-[#0A6C3B] text-white'
                      : 'bg-[#F7F8FA] text-[#374151] hover:bg-[#ECEFF3]'
                  }" data-tag="${escapeHTML(tag)}">${escapeHTML(tag)}</button>`
                ).join('')}
              </div>
            </div>`
          : ''
      }

      ${
        isRecording || question
          ? `<div class="rounded-2xl bg-[#F7F8FA] p-3.5">
              <div class="flex items-center justify-between gap-2 mb-1">
                <span class="text-xs font-medium flex items-center gap-1.5 ${isRecording ? 'text-red-600' : 'text-[#6B7280]'}">
                  ${isRecording ? '<span class="w-2 h-2 rounded-full bg-red-600 animate-pulse inline-block"></span>聞き取り中（終わったら停止）' : '話した内容'}
                </span>
                ${!isRecording && !isLoading ? `<button type="button" id="ai-clear-text-btn" class="text-xs text-[#6B7280] hover:text-[#111827]">クリア</button>` : ''}
              </div>
              <p id="ai-transcript-text" class="text-sm text-[#111827] leading-relaxed whitespace-pre-wrap">${escapeHTML(question || 'そのまま話しかけてください…')}</p>
            </div>`
          : ''
      }

      ${
        isLoading
          ? `<div class="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#EFF7F2] text-[#0A6C3B] text-sm font-semibold">
              <i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i>
              <span>もっちが確認中...</span>
            </div>`
          : ''
      }

      ${
        errorMsg
          ? `<div class="text-sm text-red-700 bg-red-50 rounded-2xl p-3.5 space-y-2.5 leading-relaxed">
              <div>${escapeHTML(errorMsg)}</div>
              ${
                question || imageBase64
                  ? `<button type="button" id="ai-retry-btn" class="text-xs font-semibold text-red-700 bg-white px-3.5 py-1.5 rounded-lg shadow-xs hover:bg-red-50">もう一度送る</button>`
                  : ''
              }
            </div>`
          : ''
      }
      ${mocchiResultHTML}
    </div>
  `;
};

export const renderHomeHTML = ({
  summary,
  pendingReviewCount = 0,
  aiState,
  gasConfigured,
  calendarEvents = [],
  getCategoryName,
  mocchiComment = null,
  mocchiBubbleVisible = true,
  hideInlineConsult = false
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

  const calData = computeCycleCalendarData({
    cycle,
    cycleExpenses,
    calendarEvents,
    todayInput: new Date()
  });
  const elapsedDays = calData.days.filter((d) => !d.isFuture);
  const last7Days = elapsedDays.slice(-7);
  const wdays = ['日', '月', '火', '水', '木', '金', '土'];

  let mascotMood = mocchiComment?.mood || (status === 'danger' ? 'strict' : status === 'warn' ? 'thinking' : 'normal');
  let mocchiLine = mocchiComment?.text || '今日もムリなく1万円うかせていこう';
  if (isLoading) {
    mascotMood = 'thinking';
    mocchiLine = '予算と予定を見て考えてるよ…';
  } else if (isRecording) {
    mascotMood = 'thinking';
    mocchiLine = 'ちゃんと聞いてるよ！話し終わったら止めてね';
  } else if (result) {
    mascotMood = result.verdict === 'OK' ? 'happy' : 'strict';
    mocchiLine = result.headline;
  }

  const progressColor =
    status === 'danger' ? 'bg-red-500' : status === 'warn' ? 'bg-amber-500' : 'bg-[#0A6C3B]';
  const amountColor =
    trueRemaining < 0 ? 'text-red-600' : status === 'danger' ? 'text-red-600' : 'text-[#111827]';
  const dailyAccentColor =
    dailyAllowance < 0 ? 'text-red-600' : status === 'warn' ? 'text-amber-600' : 'text-[#0A6C3B]';

  const shieldTextColor = {
    safe: 'text-[#0A6C3B]',
    warn: 'text-amber-600',
    danger: 'text-red-600',
    unconfigured: 'text-[#6B7280]'
  }[defense.shieldStatus] || 'text-[#6B7280]';

  const shieldDotColor = {
    safe: 'bg-[#0A6C3B]',
    warn: 'bg-amber-500',
    danger: 'bg-red-500',
    unconfigured: 'bg-[#9CA3AF]'
  }[defense.shieldStatus] || 'bg-[#9CA3AF]';

  const calendarListHTML = calendar.activeEvents.length
    ? calendar.activeEvents
        .slice(0, 6)
        .map((ev) => {
          const isSettled = Boolean(ev.isSettled || ev.settledExpenseId);
          const autoOffset = Number(ev.autoOffsetAmount) || 0;
          const effAmt = Number(ev.effectiveAmount ?? ev.estimatedAmount) || 0;
          const statusNote = isSettled
            ? `<span class="text-xs font-semibold text-[#0A6C3B]">実績記録済（二重計上なし）</span>`
            : autoOffset > 0
              ? `<span class="text-xs font-medium text-[#0A6C3B] num">${effAmt === 0 ? '本日支出で自動消込済' : `本日支出 -${formatCurrency(autoOffset)}反映 / 残${formatCurrency(effAmt)}`}</span>`
              : '';
          return `
            <div class="py-3 border-b border-[#F1F3F5] last:border-0 space-y-2">
              <div class="flex items-center justify-between gap-2.5">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span class="text-xs text-[#6B7280]">${escapeHTML(formatDateJapanese(ev.date))}</span>
                    ${statusNote}
                  </div>
                  <div class="text-sm font-semibold ${isSettled || !ev.included ? 'text-[#9CA3AF] line-through' : 'text-[#111827]'} truncate mt-0.5">${escapeHTML(ev.title)}</div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  ${
                    !isSettled
                      ? `<button type="button" class="settle-cal-event-btn h-8 px-2.5 rounded-lg bg-[#EFF7F2] hover:bg-[#E2F2E8] text-[#0A6C3B] text-xs font-semibold transition-colors" data-id="${escapeHTML(ev.id)}">
                          実績記録
                        </button>`
                      : ''
                  }
                  <button type="button" class="edit-cal-amount-btn h-8 num text-sm font-semibold px-2 rounded-lg bg-[#F7F8FA] hover:bg-[#ECEFF3] flex items-center gap-1 transition-colors ${
                    ev.included ? 'text-[#111827]' : 'text-[#9CA3AF] line-through'
                  }" data-id="${escapeHTML(ev.id)}">
                    <span>${formatCurrency(ev.estimatedAmount)}</span>
                    <i data-lucide="pencil" class="w-3.5 h-3.5 pointer-events-none text-[#9CA3AF]"></i>
                  </button>
                  <button type="button" class="toggle-cal-include-btn w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                    ev.included
                      ? 'text-[#0A6C3B] hover:bg-[#EFF7F2]'
                      : 'text-[#9CA3AF] hover:bg-[#F7F8FA]'
                  }" data-id="${escapeHTML(ev.id)}" aria-label="控除対象切替">
                    <i data-lucide="${ev.included ? 'eye' : 'eye-off'}" class="w-4 h-4 pointer-events-none"></i>
                  </button>
                  <button type="button" class="del-cal-event-btn w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-red-600 hover:bg-red-50 transition-colors" data-id="${escapeHTML(ev.id)}" aria-label="予定を削除">
                    <i data-lucide="trash-2" class="w-4 h-4 pointer-events-none"></i>
                  </button>
                </div>
              </div>
            </div>`;
        })
        .join('')
    : `<div class="py-4 text-sm text-[#6B7280] text-center">直近30日のPrivate（ユーカリ）出費予定はありません</div>`;

  const miniWeekHTML = last7Days
    .map(
      (d) => `
      <button type="button" class="nav-btn flex flex-col items-center justify-between py-2.5 px-0.5 rounded-xl transition-colors ${
        d.isNoSpend ? 'bg-[#E8F5EE]' : 'bg-[#F7F8FA]'
      }" data-tab="calendar">
        <span class="text-xs leading-none ${d.dow === 0 ? 'text-red-500' : d.dow === 6 ? 'text-blue-600' : 'text-[#9CA3AF]'}">${wdays[d.dow]}</span>
        <span class="num text-xs font-semibold text-[#374151] mt-1 leading-none">${d.day}</span>
        <div class="mt-2 h-5 flex items-center justify-center">
          ${
            d.isNoSpend
              ? `<span class="w-5 h-5 rounded-full bg-[#0A6C3B] flex items-center justify-center text-white"><i data-lucide="check" class="w-3 h-3 stroke-[2.5]"></i></span>`
              : `<span class="num text-xs font-semibold text-[#111827] tracking-tighter">${formatMiniYen(d.variableTotal)}</span>`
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
          const catIndicatorHTML = style.isUnassigned
            ? `<span class="text-xs text-[#9CA3AF]">${escapeHTML(catName)}</span>`
            : `<span class="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563]"><span class="w-2 h-2 rounded-full shrink-0" style="background:${style.bar}"></span>${escapeHTML(catName)}</span>`;
          return `
            <button type="button" class="edit-exp-btn w-full text-left px-5 py-3.5 hover:bg-[#F7F8FA] active:bg-[#F1F3F5] flex items-center justify-between gap-3 transition-colors" style="border-left: 3px solid ${style.bar}" data-id="${escapeHTML(exp.id)}" data-source="${escapeHTML(exp.source || 'manual')}">
              <div class="min-w-0 flex-1">
                <div class="text-sm font-semibold text-[#111827] truncate">${escapeHTML(label)}</div>
                <div class="mt-1 flex items-center gap-2">
                  <span class="num text-xs text-[#9CA3AF]">${escapeHTML((exp.date || '').slice(5).replace('-', '/'))}</span>
                  ${catIndicatorHTML}
                </div>
              </div>
              <span class="num text-[15px] font-semibold shrink-0 ${isIncome ? 'text-blue-600' : 'text-[#111827]'}">
                ${isIncome ? '+' : '-'}${formatCurrency(exp.amount)}
              </span>
            </button>`;
        })
        .join('')
    : `<div class="p-6 text-center text-sm text-[#6B7280]">今期間の明細はまだありません</div>`;

  return `
    ${
      pendingReviewCount > 0
        ? `<button type="button" id="open-visa-review-btn" class="w-full bg-[#FFFBEB] hover:bg-[#FEF3C7] rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-left transition-colors">
            <span class="flex items-center gap-2 text-sm font-semibold text-amber-900 truncate">
              <i data-lucide="bell" class="w-4 h-4 text-amber-600 shrink-0"></i>
              <span>VISA自動取得の確認待ち ${pendingReviewCount}件</span>
            </span>
            <span class="text-xs font-semibold text-amber-700 shrink-0 flex items-center">確認 <i data-lucide="chevron-right" class="w-4 h-4"></i></span>
          </button>`
        : ''
    }

    <!-- Card 1: Rich Colored Safe-to-Spend Hero (Modern Typography + Crisp White Contrast) -->
    <section class="rounded-[24px] p-5 text-white ${heroClass}" aria-label="あと使える金額">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium text-white/80">
          ${formatDate(cycle.startDate).slice(5).replace('-', '/')} 〜 ${formatDate(cycle.endDate).slice(5).replace('-', '/')}・残り${daysInfo.daysLeft}日
        </span>
        <button type="button" id="open-budget-mode-sheet-btn" class="text-xs font-medium text-white/90 hover:text-white transition-colors inline-flex items-center gap-0.5">
          <span>${modeLabel}</span>
          <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-white/75"></i>
        </button>
      </div>

      <div class="mt-3.5 flex items-end justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs font-medium text-white/80">実質あと使える金額</div>
          <div class="num text-[34px] leading-tight font-bold tracking-tight mt-0.5 ${trueRemaining < 0 ? 'text-red-200' : 'text-white'}">
            ${formatCurrency(trueRemaining)}
          </div>
        </div>
        <div class="bg-black/15 px-3 py-1.5 rounded-xl text-right shrink-0">
          <div class="text-xs font-medium text-white/75">1日目安</div>
          <div class="num text-lg font-bold text-white leading-snug">${formatCurrency(dailyAllowance)}</div>
        </div>
      </div>

      <!-- Floating Mocchi + Auto-Fading / Dismissible Speech Bubble (Never Naggy!) -->
      <div class="mt-3 flex items-center justify-end gap-3 min-h-[72px]">
        ${
          mocchiBubbleVisible || isLoading || isRecording || result
            ? `<div id="mocchi-bubble-wrap" class="mocchi-bubble flex-1 min-w-0 bg-white/95 rounded-2xl pl-3.5 pr-2 py-2 shadow-xs flex items-center gap-1.5 transition-opacity duration-500">
                <button type="button" id="mocchi-refresh-comment-btn" class="flex-1 text-left focus:outline-none">
                  <p class="text-xs font-semibold leading-relaxed text-[#1F2937]">${escapeHTML(mocchiLine)}</p>
                </button>
                ${
                  !isLoading && !isRecording && !result
                    ? `<button type="button" id="mocchi-dismiss-btn" class="p-1 text-[#9CA3AF] hover:text-[#4B5563] shrink-0" aria-label="吹き出しを閉じる">
                        <i data-lucide="x" class="w-3.5 h-3.5 pointer-events-none"></i>
                      </button>`
                    : ''
                }
              </div>`
            : `<div class="flex-1"></div>`
        }
        <button type="button" id="mocchi-tap-btn" class="shrink-0 transition-transform active:scale-90 focus:outline-none" aria-label="もっちのひとことを見る">
          ${renderMascotSVG(mascotMood, 'w-16 h-[74px]')}
        </button>
      </div>

      <!-- Thin Crisp Progress Bar -->
      <div class="mt-3.5 bg-black/20 rounded-full h-1.5 overflow-hidden">
        <div class="h-full bg-white rounded-full transition-all duration-500" style="width: ${pct}%;"></div>
      </div>

      <!-- 3-Column Breakdown -->
      <div class="mt-3.5 pt-3.5 border-t border-white/15 grid grid-cols-3 gap-3 text-left">
        <div>
          <div class="text-xs text-white/75">基準枠</div>
          <div class="num text-[15px] font-semibold text-white mt-0.5">${formatCurrency(effectiveBudget)}</div>
        </div>
        <div>
          <div class="text-xs text-white/75">変動費済</div>
          <div class="num text-[15px] font-semibold text-white mt-0.5">-${formatCurrency(variableExpense)}</div>
        </div>
        <div>
          <div class="text-xs text-white/75">${useReserves ? '確保・予定' : '予定出費'}</div>
          <div class="num text-[15px] font-semibold text-white mt-0.5">-${formatCurrency(reservedAndCalendar)}</div>
        </div>
      </div>
    </section>

    <!-- Card 2: Direct Mocchi Consultation Strip (Clean Borderless Tonal Actions) -->
    ${
      hideInlineConsult
        ? ''
        : `<section class="card-surface p-5" aria-label="もっちに相談">
            ${renderMocchiConsultPanelHTML({ aiState, gasConfigured, savedResistedTotal })}
          </section>`
    }

    <!-- Card 3: 7-Day No-Spend Streak Strip -->
    ${
      last7Days.length > 0
        ? `<section class="card-surface p-5 space-y-3.5" aria-label="直近7日の支出ペース">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5">
                <span class="text-sm font-bold text-[#111827]">直近7日のペース</span>
                <span class="inline-flex items-center gap-1 text-xs font-semibold text-[#0A6C3B] num">
                  <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
                  <span>${calData.currentStreak > 0 ? `${calData.currentStreak}日連続 支出ゼロ` : `支出ゼロ ${calData.noSpendCount}日`}</span>
                </span>
              </div>
              <button type="button" class="nav-btn text-xs font-medium text-[#6B7280] hover:text-[#111827] inline-flex items-center gap-0.5" data-tab="calendar">
                <span>カレンダー</span>
                <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            <div class="grid grid-cols-7 gap-1.5">${miniWeekHTML}</div>
          </section>`
        : ''
    }

    <!-- Card 4: Credit Shield & Calendar Upcoming -->
    <section class="card-surface divide-y divide-[#F1F3F5] overflow-hidden" aria-label="防衛と予定">
      <div class="p-5 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="text-xs font-medium text-[#6B7280]">翌月クレカ見込</span>
            <span class="inline-flex items-center gap-1 text-xs font-semibold ${shieldTextColor}">
              <span class="w-1.5 h-1.5 rounded-full ${shieldDotColor}"></span>
              ${escapeHTML(defense.shieldLabel)}
            </span>
          </div>
          <div class="mt-1 flex items-baseline gap-1.5">
            <span class="num text-lg font-bold text-[#111827]">${formatCurrency(defense.cardSpentTotal)}</span>
            <span class="num text-xs text-[#6B7280]">/ 残業0上限 ${formatCurrency(defense.zeroOvertimeHardCeiling)}</span>
          </div>
        </div>
        <button type="button" id="open-salary-modal-btn" class="shrink-0 bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors">
          給料記録
        </button>
      </div>

      <details class="group p-5" ${calendar.activeEvents.length > 0 ? 'open' : ''}>
        <summary class="flex items-center justify-between cursor-pointer">
          <div class="flex items-center gap-1.5">
            <span class="text-sm font-bold text-[#111827]">カレンダー予定出費</span>
            <span class="text-xs text-[#6B7280]">${calendar.activeEvents.length}件</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="num text-[15px] font-bold text-[#111827]">${formatCurrency(calendar.inCycleTotal)}</span>
            <i data-lucide="chevron-down" class="w-4 h-4 text-[#9CA3AF] transition-transform group-open:rotate-180"></i>
          </div>
        </summary>
        <div class="mt-3 pt-2 border-t border-[#F1F3F5]">
          ${calendarListHTML}
          <div class="mt-3 flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>金額タップで見込額を変更</span>
            <button type="button" id="quick-sync-gas-btn" class="font-medium text-[#4B5563] hover:text-[#111827] inline-flex items-center gap-1">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
              <span>同期</span>
            </button>
          </div>
        </div>
      </details>
    </section>

    <!-- Card 5: Recent Transactions Preview -->
    <section class="card-surface overflow-hidden" aria-label="最近の明細">
      <div class="px-5 py-4 border-b border-[#F1F3F5] flex items-center justify-between">
        <span class="text-sm font-bold text-[#111827]">最近の明細</span>
        <button type="button" class="nav-btn text-xs font-medium text-[#6B7280] hover:text-[#111827] inline-flex items-center gap-0.5" data-tab="history">
          <span>すべて見る</span>
          <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
        </button>
      </div>
      <div class="divide-y divide-[#F1F3F5]">${recentListHTML}</div>
    </section>
  `;
};
